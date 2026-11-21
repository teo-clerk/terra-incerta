// Which scene to show: the newest one that covers the place and is clear there by its own Scene Classification
// Layer (SCL), read at a coarse overview over the region alone. A tile-wide cloud percentage says little about
// one valley, so it is not used to decide.

import type { GeoRect, LevelGrid } from "./grid";
import type { Scene } from "./stac";
import { toUtm, type UtmZone } from "./utm";

export const CLEAR_MIN = 0.8;
/** A picture must have pixels for at least half the view; the card says how much. Neighbouring tiles of one pass
 * count together (choosePass). */
export const COVER_MIN = 0.5;
/** Classes that are not evidence about the ground in the index modes: saturated or defective (1), cast shadow
 * (2, in baseline 05), cloud shadow (3), cloud medium and high probability (8, 9), thin cirrus (10). 0 is nodata. */
export const NO_EVIDENCE: ReadonlySet<number> = new Set([1, 2, 3, 8, 9, 10]);

export interface SclCounts {
  total: number;
  nodata: number;
  byClass: readonly number[];
}

export function countClasses(values: ArrayLike<number>): SclCounts {
  const byClass = new Array<number>(12).fill(0);
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v >= 0 && v < 12) byClass[v] += 1;
  }
  return { total: values.length, nodata: byClass[0], byClass };
}

/** The share of the region the file has pixels for. */
export const coverage = (c: SclCounts): number => (c.total === 0 ? 0 : (c.total - c.nodata) / c.total);

/** The share of the file's pixels in the region that see the ground (unclassified, class 7, counts as clear). */
export function clearFraction(c: SclCounts): number {
  const valid = c.total - c.nodata;
  if (valid === 0) return 0;
  const blocked = c.byClass.reduce((sum, n, k) => (NO_EVIDENCE.has(k) ? sum + n : sum), 0);
  return (valid - blocked) / valid;
}

export interface Screened {
  scene: Scene;
  coverage: number;
  clear: number;
}

/** One scene's mask classes at the region's samples (0 where it has no pixels), with its own shares. */
export interface Sampled extends Screened {
  values: Uint8Array;
  unclassified: number;
}

/** What a day offers: one scene, or neighbouring tiles of one pass taken as one picture (the first decides overlaps). */
export interface Picked {
  scenes: Scene[];
  coverage: number;
  clear: number;
  unclassified: number;
}

const shares = (values: Uint8Array): Omit<Picked, "scenes"> => {
  const c = countClasses(values);
  const valid = c.total - c.nodata;
  return { coverage: coverage(c), clear: clearFraction(c), unclassified: valid ? c.byClass[7] / valid : 0 };
};

/** A pass lays two to four tiles over even the wider view's box; six bounds what an odd catalogue answer can make
 * the page open and draw. */
export const MAX_JOINED = 6;

/** Tiles of one pass as one picture: the tile covering most first, and at each sample the first tile with pixels
 * there decides, so a clear overlap never hides the first tile's cloud. A tile that decides nothing is left out, and
 * no more than six are joined. */
export function joinPass(tiles: readonly Sampled[]): Picked {
  const order = [...tiles].sort((a, b) => b.coverage - a.coverage).slice(0, MAX_JOINED);
  const joined = new Uint8Array(order[0].values.length);
  const used = new Set<number>([0]);
  for (let i = 0; i < joined.length; i++) {
    const k = order.findIndex((t) => t.values[i] !== 0);
    if (k < 0) continue;
    joined[i] = order[k].values[i];
    used.add(k);
  }
  return { scenes: order.filter((_, k) => used.has(k)).map((t) => t.scene), ...shares(joined) };
}

/** The best picture of one day's scenes: covering at least half the place and at least 80 % clear there, the one
 * covering most. With ``join``, the tiles of each pass (one datatake) count as one picture; a fire's pair does not
 * join, since its two pictures must line up pixel for pixel on one tile. */
export function choosePass(day: readonly Sampled[], join: boolean): Picked | null {
  return bestPass(joinedPasses(day, join));
}

/** One day's pictures: each pass's tiles joined (with ``join``), or each scene alone. */
export function joinedPasses(day: readonly Sampled[], join: boolean): Picked[] {
  const passes = new Map<string, Sampled[]>();
  for (const s of day) {
    const key = join && s.scene.datatake ? s.scene.datatake : s.scene.id;
    passes.set(key, [...(passes.get(key) ?? []), s]);
  }
  return [...passes.values()].map(joinPass);
}

/** Of a day's pictures, the one covering most among those covering half the place and 80 % clear there. */
export function bestPass(pictures: readonly Picked[]): Picked | null {
  const candidates = pictures.filter((p) => p.coverage >= COVER_MIN && p.clear >= CLEAR_MIN);
  return candidates.length ? candidates.reduce((best, p) => (p.coverage > best.coverage ? p : best)) : null;
}

/** Scenes grouped by day, newest day first, so screening can stop at the first day with a usable one. */
export function byDay<T extends { taken: Date }>(newestFirst: readonly T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const s of newestFirst) {
    const key = s.taken.toISOString().slice(0, 10);
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  return [...groups.values()];
}

/** Nearest-pixel positions (col, row interleaved) of an n × n grid over the region, on one overview's grid. */
export function regionSamples(r: GeoRect, zone: UtmZone, g: LevelGrid, n = 48): Int32Array {
  const out = new Int32Array(n * n * 2);
  for (let j = 0; j < n; j++) {
    const lat = r.north - ((j + 0.5) / n) * (r.north - r.south);
    for (let i = 0; i < n; i++) {
      const lon = r.west + ((i + 0.5) / n) * (r.east - r.west);
      const { e, n: north } = toUtm(lat, lon, zone);
      const k = (j * n + i) * 2;
      out[k] = Math.floor((e - g.x0) / g.resX);
      out[k + 1] = Math.floor((g.y0 - north) / g.resY);
    }
  }
  return out;
}
