// Finding the picture for a place: the catalogue's scenes over the region from the last 90 days, newest day first,
// each judged by its own cloud mask (the SCL band at its coarsest useful overview, a few kilobytes) over the region
// alone. The first day with a scene that covers enough of the place and is clear enough there wins.

import { isDroppedConnection, readAtMost } from "../lib/http";
import { withTimeout } from "../lib/signals";
import { bestPass, byDay, clearFraction, countClasses, COVER_MIN, coverage, joinedPasses, regionSamples, type Sampled, type Screened } from "./choose";
import { decodeBlock } from "./decode";
import { blocksFor, chooseLevel, levelGrids, metresPerDegreeLon, type GeoRect } from "./grid";
import { Sampler } from "./sampler";
import { onTile, pairWindows, takenIn } from "./pair";
import { BOX_KM, parseScenes, regionAround, regionParts, searchBody, STAC_SEARCH, type Region, type Scene } from "./stac";
import { BudgetExceeded } from "./broker";
import { TiffProfileError } from "./tiff";
import type { TileSource } from "./tiles";

const SEARCH_DAYS = 90;
/** Days screened that could have shown the place (a pass covering half of it), and days looked at in all: a box
 * on the edge of a neighbouring orbit's swath gets days that only graze it, which do not use up one of the six. */
const MAX_DAYS_SCREENED = 6;
const MAX_DAYS_LOOKED = 12;
/** Masks read per day at most: a pass lays a handful of tiles over a box, twelve bounds an odd catalogue answer. */
const MAX_DAY_SCENES = 12;
const SEARCH_TIMEOUT_MS = 20_000;
/** Mask samples across the region: 48 × 48 points, about 400 m apart over 20 km. */
const SAMPLES = 48;
const DAY_MS = 86_400_000;
/** Scenes asked for per page over the 20 km box: about twelve days of passes over one or two tiles. A box ``k``
 * times wider lies under about ``k`` times as many tiles of each pass, so it asks for a page ``k`` times longer, or
 * the page would end before the days it means to screen. */
const PAGE = 24;
/** A page of 24 scenes is about 200 kB, of 72 about 600 kB; anything near this is not a page of scenes. */
const MAX_ANSWER_BYTES = 4 * 1024 * 1024;

export interface Found extends Screened {
  region: Region;
  /** Share of the picture's pixels in the region the mask leaves unclassified (class 7, counted as clear). */
  unclassified: number;
  /** Every scene drawn, ``scene`` (the one covering most) first: neighbouring tiles of one pass, joined. The
   * coverage and clear share are the joined picture's. */
  scenes: Scene[];
}

export type FindResult =
  | { kind: "found"; found: Found; screened: number; listed: number; skipped: number }
  | { kind: "none"; region: Region; screened: number; listed: number; skipped: number };

const isFatal = (e: unknown) => e instanceof BudgetExceeded || (e instanceof DOMException && e.name === "AbortError");

/** One scene's cloud mask over the region, sample by sample, so neighbouring tiles of a pass can be joined. */
export async function screen(scene: Scene, region: Region, source: TileSource): Promise<Sampled> {
  const asset = scene.assets.scl;
  if (!asset) throw new Error("the scene has no cloud mask");
  const header = await source.header(asset.href, asset.fileSize);
  const full = header.levels[0];
  // Every level, since the one read is an overview: one byte per pixel throughout, as the classes are.
  if (full.width !== asset.width || full.height !== asset.height || header.levels.some((l) => l.samples !== 1 || l.bytesPerSample !== 1)) {
    throw new TiffProfileError("the cloud mask does not match what the catalogue says about it");
  }
  const grids = levelGrids(asset.affine, header.levels.map((l) => [l.width, l.height, l.tileWidth] as const));
  const widthM = (region.east - region.west) * metresPerDegreeLon((region.north + region.south) / 2);
  const li = chooseLevel(widthM / (SAMPLES + 16), grids);
  const g = grids[li], level = header.levels[li];
  const pts = regionSamples(region, scene.zone, g, SAMPLES);
  let c0 = Infinity, r0 = Infinity, c1 = -Infinity, r1 = -Infinity;
  for (let k = 0; k < pts.length; k += 2) {
    c0 = Math.min(c0, pts[k]); c1 = Math.max(c1, pts[k]); r0 = Math.min(r0, pts[k + 1]); r1 = Math.max(r1, pts[k + 1]);
  }
  const win = { col0: Math.max(0, c0), row0: Math.max(0, r0), col1: Math.min(g.width - 1, c1), row1: Math.min(g.height - 1, r1) };
  const tiles = blocksFor(win, g);
  const compressed = tiles.length ? await source.blocks(asset.href, li, level, tiles) : new Map<string, Uint8Array>();
  const decoded = new Map<string, Uint8Array | Uint16Array>();
  for (const [key, bytes] of compressed) decoded.set(key, await decodeBlock(bytes, level));
  const sampler = new Sampler({ width: g.width, height: g.height, tileWidth: level.tileWidth, tileHeight: level.tileHeight, samples: 1,
    nodata: 0, scale: 1, offset: 0, blocks: decoded, grid: new Float64Array(0) });
  const values = new Uint8Array(pts.length / 2);
  for (let i = 0; i < values.length; i++) values[i] = sampler.value(pts[2 * i], pts[2 * i + 1], 0);
  const counts = countClasses(values);
  const valid = counts.total - counts.nodata;
  return { scene, values, coverage: coverage(counts), clear: clearFraction(counts), unclassified: valid ? counts.byClass[7] / valid : 0 };
}

export interface FindOptions {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  /** The pause before asking again after a dropped connection (tests pass 0). */
  retryDelayMs?: (attempt: number) => number;
}

/** Times the catalogue is asked again after a dropped connection. */
const SEARCH_RETRIES = 2;

/** The catalogue's answer, asked again when the connection drops (the network changed, say); a refusal or a timeout
 * is not asked again. */
async function ask(body: string, opts: FindOptions): Promise<Response> {
  // One timeout for the whole search, retries included.
  const signal = withTimeout(SEARCH_TIMEOUT_MS, opts.signal);
  for (let attempt = 0; ; attempt++) {
    try {
      return await (opts.fetchImpl ?? fetch)(STAC_SEARCH, {
        method: "POST", headers: { "Content-Type": "application/json" }, body, signal,
        credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
      });
    } catch (e) {
      if (signal.aborted || !isDroppedConnection(e) || attempt >= SEARCH_RETRIES) throw e;
      await new Promise((r) => setTimeout(r, (opts.retryDelayMs ?? ((n) => 500 * 2 ** n))(attempt)));
    }
  }
}

type Listed = { scenes: Scene[]; skipped: number };

/** One rectangle's scenes in a time window, newest first. Throws when the catalogue cannot be read. */
async function searchPart(part: GeoRect, from: Date, to: Date, opts: FindOptions, gridCode: string | undefined, limit: number): Promise<Listed> {
  const response = await ask(JSON.stringify(searchBody(part, from, to, limit, gridCode)), opts);
  if (!response.ok) throw new Error(`the Sentinel-2 catalogue answered ${response.status}`);
  const bytes = await readAtMost(response, MAX_ANSWER_BYTES, "the Sentinel-2 catalogue's answer");
  return parseScenes(JSON.parse(new TextDecoder().decode(bytes)));
}

/** The catalogue's scenes over the region in a time window, newest first: a box over the antimeridian is asked for
 * one side at a time, and a scene listed on both sides is kept once. */
async function search(region: Region, from: Date, to: Date, opts: FindOptions, gridCode?: string, limit = PAGE): Promise<Listed> {
  const answers = await Promise.all(regionParts(region).map((part) => searchPart(part, from, to, opts, gridCode, limit)));
  if (answers.length === 1) return answers[0];
  const seen = new Set<string>();
  const scenes = answers.flatMap((a) => a.scenes).sort((a, b) => b.taken.getTime() - a.taken.getTime())
    .filter((sc) => (seen.has(sc.id) ? false : (seen.add(sc.id), true)));
  return { scenes, skipped: answers.reduce((n, a) => n + a.skipped, 0) };
}

type NewestClear = { found: Found | null; screened: number; skipped: number };

/** The newest day's picture that is clear enough over the region, screening at most six days that cover it (twelve
 * in all); with ``join``, the tiles of one pass count as one picture. Throws when the page stops or runs out of
 * budget, or when not one mask could be read (a failure, not a run of cloudy days). */
async function screenNewest(scenes: readonly Scene[], region: Region, source: TileSource, opts: FindOptions, join: boolean): Promise<NewestClear> {
  let screened = 0, skipped = 0, covering = 0;
  let firstFailure: unknown;
  for (const day of byDay(scenes).slice(0, MAX_DAYS_LOOKED)) {
    if (covering >= MAX_DAYS_SCREENED) break;
    opts.signal?.throwIfAborted();
    // One scene whose mask cannot be read (a missing file, a header that does not match the catalogue) is left
    // out; the place is given up on only when the page itself is stopped or out of budget.
    const settled = await Promise.allSettled(day.slice(0, MAX_DAY_SCENES).map((s) => screen(s, region, source)));
    const fatal = settled.find((r): r is PromiseRejectedResult => r.status === "rejected" && isFatal(r.reason));
    if (fatal) throw fatal.reason;
    const results = settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    firstFailure ??= settled.find((r): r is PromiseRejectedResult => r.status === "rejected")?.reason;
    skipped += settled.length - results.length;
    screened += results.length;
    const pictures = joinedPasses(results, join);
    const pick = bestPass(pictures);
    if (pictures.some((p) => p.coverage >= COVER_MIN)) covering += 1;
    if (pick) {
      const { scenes: drawn, coverage: cover, clear, unclassified } = pick;
      return { found: { scene: drawn[0], scenes: drawn, coverage: cover, clear, unclassified, region }, screened, skipped };
    }
  }
  if (screened === 0 && firstFailure !== undefined) throw firstFailure;
  return { found: null, screened, skipped };
}

/** Beyond the archive's 85°, the box folds over the pole: nothing is asked. */
const folded = (r: Region) => r.south >= r.north;

/** The newest clear picture of a box ``sizeKm`` across around a place (the 20 km box, or the wider view's 60), or why
 * there is none. Throws when the catalogue cannot be read. */
export async function findScene(lat: number, lon: number, now: Date, source: TileSource, opts: FindOptions = {}, sizeKm = BOX_KM): Promise<FindResult> {
  const region = regionAround(lat, lon, sizeKm);
  if (folded(region)) return { kind: "none", region, screened: 0, listed: 0, skipped: 0 };
  const limit = Math.round((PAGE * sizeKm) / BOX_KM);
  const { scenes, skipped: unusable } = await search(region, new Date(now.getTime() - SEARCH_DAYS * DAY_MS), now, opts, undefined, limit);
  const { found, screened, skipped } = await screenNewest(scenes, region, source, opts, true);
  const counts = { screened, listed: scenes.length, skipped: unusable + skipped };
  return found ? { kind: "found", found, ...counts } : { kind: "none", region, ...counts };
}

export type PairResult =
  | { kind: "found"; region: Region; before: Found; after: Found; screened: number; listed: { before: number; after: number } }
  | { kind: "none"; region: Region; missing: "before" | "after"; screened: number; listed: { before: number; after: number } };

/** A fire's two pictures around its last reported place: the newest clear one since its first report, then the newest
 * clear one of the same tile from before it (pair.ts says when). Both searches send the same box; the second also
 * names the tile, which the box already implies, so a box over several tiles still finds the one it needs. */
export async function findPair(lat: number, lon: number, firstReport: Date, now: Date, source: TileSource, opts: FindOptions = {}): Promise<PairResult> {
  const region = regionAround(lat, lon);
  const w = pairWindows(firstReport, now);
  if (folded(region) || w.after.from.getTime() >= w.after.to.getTime()) return { kind: "none", region, missing: "after", screened: 0, listed: { before: 0, after: 0 } };
  const afterList = await search(region, w.after.from, w.after.to, opts);
  // A fire's two pictures must line up pixel for pixel on one tile: neither is joined.
  const after = await screenNewest(takenIn(afterList.scenes, w.after), region, source, opts, false);
  if (!after.found) return { kind: "none", region, missing: "after", screened: after.screened, listed: { after: afterList.scenes.length, before: 0 } };
  const beforeList = await search(region, w.before.from, w.before.to, opts, after.found.scene.gridCode);
  const listed = { after: afterList.scenes.length, before: beforeList.scenes.length };
  // The catalogue is trusted no further than this: scenes of another tile, projection or time are dropped here too.
  const before = await screenNewest(takenIn(onTile(beforeList.scenes, after.found.scene), w.before), region, source, opts, false);
  const screened = after.screened + before.screened;
  if (!before.found) return { kind: "none", region, missing: "before", screened, listed };
  return { kind: "found", region, before: before.found, after: after.found, screened, listed };
}
