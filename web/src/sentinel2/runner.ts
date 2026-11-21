// What drawing a Cesium tile, reading the value under the cursor and counting a burned area each ask of the workers,
// written once: every file tile is cut where it is owned, then the pieces are drawn or counted. RenderPool
// (pool.ts) sends each step to a worker; LocalRunner runs them in place, for the unit tests.

import type { Mode } from "./bands";
import { intersectWindows, sourceWindow, type GeoRect, type Window } from "./grid";
import { InflatedTiles, checkInflated, runCount, runCut, runDraw, type BurnCut, type CountDone, type CountJob, type CutDone, type CutFiles,
  type CutRaster, type CutRequest, type DrawDone, type DrawJob, type GroundPlace, type TileShape } from "./job";
import { checkPatch, windowSize, type Piece } from "./patch";
import type { SeverityCounts } from "./severity";
import type { AssetRole } from "./stac";
import type { UtmZone } from "./utm";

/** One file at one overview as a job carries it: its compressed file tiles and the tile's control grid on it. */
export interface JobRaster extends TileShape {
  /** The file and overview, "href|level", to key inflated tiles across jobs. */
  file: string;
  nodata: number;
  scale: number;
  offset: number;
  /** Compressed file tiles keyed "tx,ty". */
  blocks: { key: string; bytes: Uint8Array }[];
  /** The Cesium tile's control grid on this overview; empty when counting over the whole box. */
  grid: Float64Array;
}

export type JobFiles = Partial<Record<AssetRole, JobRaster>>;

export interface RenderJob {
  mode: Mode;
  tilePx: number;
  /** Every file the view reads, each at its own overview with its own control grid. */
  rasters: JobFiles;
  /** Burn severity: the same files from the picture before, on the same grids. */
  prior?: JobFiles;
}

export interface RenderDone {
  rgba: Uint8ClampedArray;
  /** Waiting for the pixels: the slowest owner's cut, inflating included. */
  inflateMs: number;
  drawMs: number;
  /** File tiles inflated for this tile (0 when all were held). */
  inflated: number;
}

/** The value under the cursor: per file, the file tile holding the pixel, the pixel as a 1 × 1 window. */
export interface ProbeJob {
  rasters: Partial<Record<AssetRole, CutRequest>>;
}

export interface ProbeDone {
  /** The stored samples at the pixel, per file. */
  values: Partial<Record<AssetRole, number[]>>;
}

/** One file over the whole searched box at one overview, with that overview's place on the ground, for counting. */
export interface AreaRaster extends JobRaster, GroundPlace {}

type BurnFiles = Record<"nir08" | "swir22" | "scl", AreaRaster>;

export interface AreaJob {
  region: GeoRect;
  zone: UtmZone;
  /** Samples across and down the box. */
  n: number;
  after: BurnFiles;
  before: BurnFiles;
}

export interface AreaDone {
  counts: SeverityCounts;
}

/** The window of a file a job reads: what its tile samples (a pixel of margin), within the file tiles it was given;
 * all of them when counting, which has no tile. */
export function jobWindow(r: JobRaster): Window {
  let col0 = Infinity, row0 = Infinity, col1 = -Infinity, row1 = -Infinity;
  for (const { key } of r.blocks) {
    const [tx, ty] = key.split(",").map(Number);
    col0 = Math.min(col0, tx * r.tileWidth); col1 = Math.max(col1, (tx + 1) * r.tileWidth - 1);
    row0 = Math.min(row0, ty * r.tileHeight); row1 = Math.max(row1, (ty + 1) * r.tileHeight - 1);
  }
  const given = { col0: Math.max(0, col0), row0: Math.max(0, row0), col1: Math.min(r.width - 1, col1), row1: Math.min(r.height - 1, row1) };
  return r.grid.length ? intersectWindows(sourceWindow(r.grid, r), given) : given;
}

type Sets = readonly (Partial<Record<string, JobRaster>> | undefined)[];

/** Refuses, before anything is cut, a file whose window would make a patch over PATCH_BYTES_MAX: the window spans
 * the file tiles given, which a sparse tile table can spread far apart. */
function checkWindows(sets: Sets): void {
  for (const set of sets) {
    for (const r of Object.values(set ?? {})) {
      if (!r) continue;
      const { cols, rows } = windowSize(jobWindow(r));
      checkPatch(cols, rows, r.samples, r.bytesPerSample);
    }
  }
}
type Pieces = readonly CutDone["pieces"][number][];

const isArea = (r: JobRaster): r is AreaRaster => "x0" in r;

const tileShape = ({ width, height, tileWidth, tileHeight, samples, bytesPerSample, predictor }: TileShape): TileShape =>
  ({ width, height, tileWidth, tileHeight, samples, bytesPerSample, predictor });

/** A file as a draw or a count reads it, before its pieces are cut. */
function shellOf(r: JobRaster, window: Window): Omit<CutRaster, "pieces"> & Partial<GroundPlace> {
  const ground = isArea(r) ? { x0: r.x0, y0: r.y0, resX: r.resX, resY: r.resY } : {};
  return { window, samples: r.samples, bytesPerSample: r.bytesPerSample, nodata: r.nodata, scale: r.scale, offset: r.offset, grid: r.grid, ...ground };
}

/** Every file tile of some sets of files as a cut request, and the files again with the pieces cut for each. */
export function splitFiles(sets: Sets): { requests: CutRequest[]; files: (pieces: Pieces) => (CutFiles | undefined)[] } {
  const requests: CutRequest[] = [];
  const goesTo: { set: number; role: string }[] = [];
  const shells = sets.map((set, s) => set && Object.entries(set).map(([role, r]) => {
    const raster = r as JobRaster, window = jobWindow(raster);
    for (const { key, bytes } of raster.blocks) {
      requests.push({ ...tileShape(raster), file: raster.file, key, bytes, window });
      goesTo.push({ set: s, role });
    }
    return [role, shellOf(raster, window)] as const;
  }));
  const files = (pieces: Pieces) => {
    const out = shells.map((shell) => shell && Object.fromEntries(shell.map(([role, r]) => [role, { ...r, pieces: [] as Piece[] }])));
    pieces.forEach((p, i) => { if (p) out[goesTo[i].set]?.[goesTo[i].role].pieces.push(p); });
    return out as (CutFiles | undefined)[];
  };
  return { requests, files };
}

/** One worker's answer to a set of cuts, gathered back into request order. */
export type Cut = Pick<CutDone, "pieces" | "inflated" | "ms">;

/** A job failed because its worker crashed or stopped answering, and has been replaced: worth trying again. */
export class WorkerLost extends Error {
  override name = "WorkerLost";
}

/** Runs a job again, once, if a worker was lost under it. Every step starts from the job, whose compressed bytes
 * were copied to the workers, never moved, so a second run cuts and draws afresh on the worker put in its place. */
async function onceMore<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof WorkerLost) return run();
    throw e;
  }
}

export abstract class JobRunner {
  /** Cuts each request's window from its file tile, at the worker that owns the tile; ``urgent`` ones (the value
   * under the cursor) inflate ahead of the tiles waiting. */
  protected abstract cut(requests: CutRequest[], urgent?: boolean): Promise<Cut>;
  protected abstract draw(job: Omit<DrawJob, "kind" | "id">): Promise<Pick<DrawDone, "rgba" | "ms">>;
  protected abstract count(job: Omit<CountJob, "kind" | "id">): Promise<Pick<CountDone, "counts">>;

  render(job: RenderJob): Promise<RenderDone> {
    return onceMore(() => this.renderOnce(job));
  }

  probe(job: ProbeJob): Promise<ProbeDone> {
    return onceMore(() => this.probeOnce(job));
  }

  area(job: AreaJob): Promise<AreaDone> {
    return onceMore(() => this.areaOnce(job));
  }

  private async renderOnce(job: RenderJob): Promise<RenderDone> {
    const split = splitFiles([job.rasters, job.prior]);
    checkInflated(split.requests);
    checkWindows([job.rasters, job.prior]);
    const cut = await this.cut(split.requests);
    const [rasters, prior] = split.files(cut.pieces);
    const drawn = await this.draw({ mode: job.mode, tilePx: job.tilePx, rasters: rasters ?? {}, ...(prior ? { prior } : {}) });
    return { rgba: drawn.rgba, inflateMs: cut.ms, drawMs: drawn.ms, inflated: cut.inflated };
  }

  private async probeOnce(job: ProbeJob): Promise<ProbeDone> {
    const asked = Object.entries(job.rasters) as [AssetRole, CutRequest][];
    checkInflated(asked.map(([, q]) => q));
    const cut = await this.cut(asked.map(([, q]) => q), true);
    const values: Partial<Record<AssetRole, number[]>> = {};
    asked.forEach(([role, q], i) => { const p = cut.pieces[i]; if (p) values[role] = Array.from(p.data.subarray(0, q.samples)); });
    return { values };
  }

  private async areaOnce(job: AreaJob): Promise<AreaDone> {
    const split = splitFiles([job.after, job.before]);
    checkInflated(split.requests);
    checkWindows([job.after, job.before]);
    const cut = await this.cut(split.requests);
    const [after, before] = split.files(cut.pieces) as BurnCut[];
    const done = await this.count({ region: job.region, zone: job.zone, n: job.n, after, before });
    return { counts: done.counts };
  }
}

/** Every step in place, on one cache: what the workers run, without workers. */
export class LocalRunner extends JobRunner {
  private readonly tiles: InflatedTiles;

  constructor(cacheBytes = 64 * 1024 * 1024) {
    super();
    this.tiles = new InflatedTiles(cacheBytes);
  }

  protected cut(requests: CutRequest[], urgent = false): Promise<Cut> {
    return runCut({ id: 0, requests, urgent }, this.tiles);
  }

  protected async draw(job: Omit<DrawJob, "kind" | "id">): Promise<Pick<DrawDone, "rgba" | "ms">> {
    return runDraw({ kind: "draw", id: 0, ...job });
  }

  protected async count(job: Omit<CountJob, "kind" | "id">): Promise<Pick<CountDone, "counts">> {
    return runCount({ kind: "count", id: 0, ...job });
  }
}
