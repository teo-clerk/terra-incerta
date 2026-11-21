// What a worker does, in two kinds of job. A cut: the worker that owns a file tile (the pool picks it by the tile's
// name, so a file tile is inflated by one worker only) inflates it once, keeps it in a cache capped in bytes, and
// copies out the window a Cesium tile needs. A draw (or a count): any worker lays the pieces cut for each file into
// one patch and draws the tile from the patches. Pure apart from the clock, so the unit tests run exactly what the
// workers run (runner.ts runs the same jobs in place).

import { reflectance, type Mode } from "./bands";
import { decodeBlock } from "./decode";
import type { GeoRect, Window } from "./grid";
import { ByteLru } from "./lru";
import { assemble, cutPiece, PatchReader, type Decoded, type Piece } from "./patch";
import { renderPlanes, type Plane, type Planes } from "./render";
import { nbr, NOT_MEASURED, sampleRegion, verdict, type SeverityCounts } from "./severity";
import type { AssetRole } from "./stac";
import { toUtm, type UtmZone } from "./utm";

export type { Decoded } from "./patch";

/** A file tile's layout, as its overview's header gives it. */
export interface TileShape {
  width: number;
  height: number;
  tileWidth: number;
  tileHeight: number;
  samples: number;
  bytesPerSample: 1 | 2;
  predictor: 1 | 2;
}

/** One file tile to inflate (unless the owner holds it already) and the window to cut from it. */
export interface CutRequest extends TileShape {
  /** The file and overview, "href|level"; with ``key``, the tile's name in every cache. */
  file: string;
  /** "tx,ty" */
  key: string;
  bytes: Uint8Array;
  window: Window;
}

/** One file's pixels for a draw or a count: the window, the pieces cut for it, and how to read its values. */
export interface CutRaster {
  window: Window;
  samples: number;
  /** 1 for the 8-bit files (the true-colour picture, the mask), whose patches stay 8-bit. */
  bytesPerSample: 1 | 2;
  nodata: number;
  scale: number;
  offset: number;
  grid: Float64Array;
  pieces: Piece[];
}

export type CutFiles = Partial<Record<AssetRole, CutRaster>>;

/** Where one overview lies on the ground, for counting by UTM position. */
export interface GroundPlace {
  x0: number;
  y0: number;
  resX: number;
  resY: number;
}

export type BurnRole = "nir08" | "swir22" | "scl";
export type BurnCut = Record<BurnRole, CutRaster & GroundPlace>;

/** ``urgent``: the value under the cursor, inflated ahead of the tiles waiting. */
export type CutJob = { kind: "cut"; id: number; requests: CutRequest[]; urgent?: boolean };
export type DrawJob = { kind: "draw"; id: number; mode: Mode; tilePx: number; rasters: CutFiles; prior?: CutFiles };
export type CountJob = { kind: "count"; id: number; region: GeoRect; zone: UtmZone; n: number; after: BurnCut; before: BurnCut };
export type WorkerJob = CutJob | DrawJob | CountJob;

export interface CutDone {
  id: number;
  ok: true;
  /** One per request, in order; null where the window misses the tile. */
  pieces: (Piece | null)[];
  /** File tiles inflated for this job (0 when all were held). */
  inflated: number;
  ms: number;
}

export interface DrawDone {
  id: number;
  ok: true;
  rgba: Uint8ClampedArray;
  ms: number;
}

export interface CountDone {
  id: number;
  ok: true;
  counts: SeverityCounts;
}

export interface JobFailed {
  id: number;
  ok: false;
  message: string;
}

export type WorkerReply = CutDone | DrawDone | CountDone | JobFailed;

const MB = 1024 * 1024;
/** The most one job may have inflated. An honest job holds a few MB (a 10 m tile's file tiles) to about 25 (the
 * burned area's six files over the box); a tile table promising far more is refused before anything is inflated,
 * since the byte budget counts compressed bytes and deflate can grow them a thousandfold. */
export const JOB_INFLATED_MAX = 96 * MB;
/** File tiles one worker inflates at a time: each holds its whole output (up to 3 MB) until it is done. */
export const INFLATE_AT_ONCE = 2;

/** Refuses file tiles that would inflate past JOB_INFLATED_MAX, from the sizes their headers give. */
export function checkInflated(tiles: readonly TileShape[]): void {
  const bytes = tiles.reduce((sum, t) => sum + t.tileWidth * t.tileHeight * t.samples * t.bytesPerSample, 0);
  if (bytes > JOB_INFLATED_MAX) throw new Error(`this job would hold ${Math.round(bytes / MB)} MB inflated, more than the ${JOB_INFLATED_MAX / MB} MB one job may`);
}

/** A worker's inflated file tiles: a cache capped in bytes, each tile inflated once however many jobs ask for it at
 * the same moment, and at most INFLATE_AT_ONCE inflating at a time. */
export class InflatedTiles {
  private readonly lru: ByteLru<Decoded>;
  private readonly inflating = new Map<string, Promise<Decoded>>();
  private active = 0;
  /** Tiles waiting for a slot, first served first. */
  private readonly waiting: { id: string; go: () => void }[] = [];

  constructor(maxBytes: number, private readonly atOnce = INFLATE_AT_ONCE) {
    this.lru = new ByteLru<Decoded>(maxBytes, (v) => v.byteLength);
  }

  /** A file tile's samples; ``fresh`` when this call inflated them. An ``urgent`` tile waits ahead of the others. */
  async get(q: CutRequest, urgent = false): Promise<{ pixels: Decoded; fresh: boolean }> {
    // The layout is part of the name: a file read again with another header is never cut with the old one's tiles.
    const id = `${q.file}|${q.key}|${q.tileWidth}x${q.tileHeight}x${q.samples}x${q.bytesPerSample}x${q.predictor}`;
    const held = this.lru.get(id);
    if (held) return { pixels: held, fresh: false };
    const pending = this.inflating.get(id);
    if (pending) {
      if (urgent) this.promote(id);
      return { pixels: await pending, fresh: false };
    }
    const made = this.inflate(id, q, urgent).then((pixels) => { this.lru.set(id, pixels); return pixels; });
    this.inflating.set(id, made);
    try {
      return { pixels: await made, fresh: true };
    } finally {
      this.inflating.delete(id);
    }
  }

  /** Moves a tile still waiting for a slot to the front: an urgent read needs it, though a draw asked first. */
  private promote(id: string): void {
    const at = this.waiting.findIndex((w) => w.id === id);
    if (at > 0) this.waiting.unshift(...this.waiting.splice(at, 1));
  }

  private async inflate(id: string, q: CutRequest, urgent: boolean): Promise<Decoded> {
    // A free slot is taken; otherwise one is handed over by the inflation finishing before.
    if (this.active < this.atOnce) this.active += 1;
    else await new Promise<void>((go) => (urgent ? this.waiting.unshift({ id, go }) : this.waiting.push({ id, go })));
    try {
      return await decodeBlock(q.bytes, { ...q, offsets: [], counts: [] });
    } finally {
      const next = this.waiting.shift();
      if (next) next.go();
      else this.active -= 1;
    }
  }
}

export async function runCut(job: Pick<CutJob, "id" | "requests" | "urgent">, tiles: InflatedTiles, now: () => number = () => performance.now()): Promise<CutDone> {
  const t0 = now();
  checkInflated(job.requests);
  let inflated = 0;
  const pieces = await Promise.all(job.requests.map(async (q) => {
    const { pixels, fresh } = await tiles.get(q, job.urgent);
    if (fresh) inflated += 1;
    return cutPiece(pixels, q, q.window);
  }));
  return { id: job.id, ok: true, pieces, inflated, ms: now() - t0 };
}

const patchOf = (r: CutRaster) => assemble(r.window, r.samples, r.nodata, r.pieces, r.bytesPerSample);
const cutPlane = (r: CutRaster): Plane => ({ patch: patchOf(r), nodata: r.nodata, scale: r.scale, offset: r.offset, grid: r.grid });
const planesOf = (files: CutFiles): Planes => Object.fromEntries(Object.entries(files).map(([role, r]) => [role, cutPlane(r)]));

export function runDraw(job: DrawJob, now: () => number = () => performance.now()): DrawDone {
  const t0 = now();
  const rgba = renderPlanes(job.mode, planesOf(job.rasters), job.tilePx, job.prior ? planesOf(job.prior) : undefined);
  return { id: job.id, ok: true, rgba, ms: now() - t0 };
}

type BurnSide = { files: BurnCut; read: Record<BurnRole, PatchReader> };

function burnSide(files: BurnCut): BurnSide {
  const read = Object.fromEntries(Object.entries(files).map(([role, r]) => [role, new PatchReader(patchOf(r), r.nodata)])) as Record<BurnRole, PatchReader>;
  return { files, read };
}

/** The mask's class at the pixel holding a UTM position (nearest: classes are not averaged). */
function valueAt(side: BurnSide, role: BurnRole, e: number, n: number): number {
  const r = side.files[role];
  return side.read[role].value(Math.floor((e - r.x0) / r.resX), Math.floor((r.y0 - n) / r.resY), 0);
}

/** A band's value at a UTM position, bilinear between pixel centres, exactly as the drawing reads it. */
function bandAt(side: BurnSide, role: "nir08" | "swir22", e: number, n: number): number {
  const r = side.files[role];
  return side.read[role].bilinear((e - r.x0) / r.resX - 0.5, (r.y0 - n) / r.resY - 0.5, 0);
}

function ratioAt(side: BurnSide, e: number, n: number): number | null | undefined {
  const { nir08, swir22 } = side.files;
  const dn = bandAt(side, "nir08", e, n), ds = bandAt(side, "swir22", e, n);
  if (dn === nir08.nodata || ds === swir22.nodata) return undefined;
  return nbr(reflectance(dn, nir08.scale, nir08.offset), reflectance(ds, swir22.scale, swir22.offset));
}

/** The burn verdict at evenly spread points over the box, counted: the burned area's numbers. */
export function runCount(job: CountJob): CountDone {
  const after = burnSide(job.after), before = burnSide(job.before);
  const counts = sampleRegion(job.region, job.n, (lat, lon) => {
    const { e, n } = toUtm(lat, lon, job.zone);
    const ca = valueAt(after, "scl", e, n), cb = valueAt(before, "scl", e, n);
    if (ca === job.after.scl.nodata || cb === job.before.scl.nodata) return NOT_MEASURED;
    const quick = verdict(cb, ca, 0, 0);
    if (quick < 0) return quick;
    const ra = ratioAt(after, e, n), rb = ratioAt(before, e, n);
    if (ra === undefined || rb === undefined) return NOT_MEASURED;
    return verdict(cb, ca, rb, ra);
  });
  return { id: job.id, ok: true, counts };
}
