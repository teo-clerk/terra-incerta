// A scene's Cesium tiles, planned on the main thread: for each file the view reads, which overview and which file
// tiles (inside the region only, so the bytes stay capped), then the broker's bytes to a worker in one job. Pure
// of Cesium, so it is tested in Node.

import type { CogHeader } from "./tiff";
import { TiffProfileError } from "./tiff";
import type { CutRequest } from "./job";
import type { AreaDone, AreaJob, AreaRaster, JobFiles, JobRaster, ProbeDone, ProbeJob, RenderDone, RenderJob } from "./runner";
import { finestM, LAYOUT, missingAssets, MODES, type Mode } from "./bands";
import { blocksFor, chooseLevel, controlGrid, intersectWindows, levelGrids, metresPerDegreeLon, sourceWindow, tileGroundResolution, type GeoRect, type LevelGrid, type Window } from "./grid";
import type { AssetRole, Region, Scene, SceneAsset } from "./stac";
import { toUtm } from "./utm";

export interface TileSource {
  header(href: string, size?: number | null): Promise<CogHeader>;
  /** A file tile's compressed bytes if already read; never fetches. */
  peek(href: string, levelIndex: number, tx: number, ty: number): Uint8Array | null;
  blocks(href: string, levelIndex: number, level: CogHeader["levels"][number], tiles: readonly { tx: number; ty: number }[]): Promise<Map<string, Uint8Array>>;
}

/** The workers, or their stand-in in the tests: each file tile is cut where it is owned (runner.ts). */
export interface TileRenderer {
  render(job: RenderJob): Promise<RenderDone>;
  probe(job: ProbeJob): Promise<ProbeDone>;
  area(job: AreaJob): Promise<AreaDone>;
}

/** A Cesium tile's files from one scene, ready for a job, and the pixel size of the first. */
type TileFiles = { rasters: JobFiles; servedM: number };

/** The stored values under a point, per file, and the pixel size each was read at. */
export interface SceneReading {
  values: Partial<Record<AssetRole, number[]>>;
  resM: Partial<Record<AssetRole, number>>;
  /** Each file's no-data value, from its header. */
  nodata: Partial<Record<AssetRole, number>>;
}

/** The files read for the value under the cursor: the view's bands, and always the mask, whose header and coarse
 * tiles were read when the scene was chosen. True colour has no values of its own worth reading out. */
function probeRoles(mode: Mode): AssetRole[] {
  return [...new Set<AssetRole>([...MODES[mode].assets.filter((r) => r !== "visual"), "scl"])];
}

/** Timings kept for the last 500 tiles (enough for a median), and the finest overview drawn so far. */
export class TileStats {
  static readonly KEEP = 500;
  tiles = 0;
  empty = 0;
  finestM: number | null = null;
  inflateMs: number[] = [];
  drawMs: number[] = [];
  /** File tiles inflated, summed over the workers: more than ``fileTiles`` when one was inflated twice (by two
   * workers, or again after the cache let it go). */
  inflations = 0;
  /** Distinct file tiles sent to the workers. */
  fileTiles = 0;
  readonly #sent = new Set<string>();

  record(inflateMs: number, drawMs: number, servedM: number, inflated = 0, fileTiles: readonly string[] = []): void {
    this.tiles += 1;
    this.finestM = this.finestM === null ? servedM : Math.min(this.finestM, servedM);
    this.inflateMs = [...this.inflateMs.slice(1 - TileStats.KEEP), inflateMs];
    this.drawMs = [...this.drawMs.slice(1 - TileStats.KEEP), drawMs];
    this.inflations += inflated;
    for (const id of fileTiles) this.#sent.add(id);
    this.fileTiles = this.#sent.size;
  }
}

/** Every file tile a job carries, as "file|level|tx,ty". */
const jobFileTiles = (...sets: (JobFiles | undefined)[]): string[] =>
  sets.flatMap((set) => Object.values(set ?? {}).flatMap((r) => r.blocks.map((b) => `${r.file}|${b.key}`)));

type Opened = { header: CogHeader; grids: LevelGrid[]; clip: Window[] };

/** One file's part in a Cesium tile: the overview, its grid under the tile, and the file tiles to read. */
type Planned = { role: AssetRole; asset: SceneAsset; header: CogHeader; li: number; g: LevelGrid; grid: Float64Array; tiles: { tx: number; ty: number }[] };

/** Cesium's geographic levels for a region: from where at most 2 × 2 tiles cover it (fewer requests than the
 * region has pixels at a distance) to the first level finer than the data, beyond which Cesium magnifies. */
export function levelRange(region: Region, resM: number, tilePx = 256): { min: number; max: number } {
  const span = Math.max(region.east - region.west, region.north - region.south);
  const min = Math.max(0, Math.floor(Math.log2(180 / span)) - 1);
  const metresPer180 = 180 * metresPerDegreeLon((region.north + region.south) / 2);
  return { min, max: Math.max(min, Math.ceil(Math.log2(metresPer180 / (tilePx * resM)))) };
}

export class SceneTiles {
  private readonly opened = new Map<string, Promise<Opened>>();
  readonly stats = new TileStats();

  constructor(
    readonly scene: Scene,
    readonly region: Region,
    private readonly source: TileSource,
    private readonly renderer: TileRenderer,
    /** Called after each tile is drawn, including tiles drawn wholly from memory, which the broker never sees. */
    private readonly onTile: () => void = () => undefined,
    readonly tilePx = 256,
    /** The picture before a fire, on the same tile, for burn severity. */
    readonly prior: SceneTiles | null = null,
  ) {}

  /** The catalogue sizes of the files read so far: each opened for drawing, and the mask read to choose the scene. */
  files(): number[] {
    const read = new Set([...this.opened.keys(), ...(this.scene.assets.scl ? [this.scene.assets.scl.href] : [])]);
    return Object.values(this.scene.assets).filter((a): a is SceneAsset => !!a && read.has(a.href)).map((a) => a.fileSize ?? 0);
  }

  /** A Cesium tile's RGBA, top row first; null when the scene has nothing there. */
  async tile(rect: GeoRect, mode: Mode): Promise<Uint8ClampedArray | null> {
    const { assets, pair } = MODES[mode];
    const missing = missingAssets(this.scene, mode);
    if (missing.length) throw new Error(`this scene has no ${missing.join(", ")} file for the ${mode} view`);
    if (pair && !this.prior) throw new Error(`the ${mode} view needs the picture before`);
    // A view is never read finer than its coarsest band: infrared reads red from its 20 m overview.
    const ground = Math.max(tileGroundResolution(rect, this.tilePx), finestM(this.scene, mode));
    const [own, prior] = await Promise.all([this.read(rect, assets, ground), pair && this.prior ? this.prior.read(rect, assets, ground) : null]);
    if (!own || (pair && !prior)) { this.stats.empty += 1; return null; }
    const job = { mode, tilePx: this.tilePx, rasters: own.rasters, ...(prior ? { prior: prior.rasters } : {}) };
    const done = await this.renderer.render(job);
    this.stats.record(done.inflateMs, done.drawMs, own.servedM, done.inflated, jobFileTiles(job.rasters, job.prior));
    this.onTile();
    return done.rgba;
  }

  /** This scene's files for a Cesium tile, each at the overview for the ground resolution; null when the region has
   * nothing under the tile. */
  async read(rect: GeoRect, roles: readonly AssetRole[], ground: number): Promise<TileFiles | null> {
    const missing = roles.filter((r) => !this.scene.assets[r]);
    if (missing.length) throw new Error(`this scene has no ${missing.join(", ")} file`);
    const planned = await Promise.all(roles.map((role) => this.plan(role, rect, ground)));
    const first = planned[0];
    if (first.tiles.length === 0) return null;
    const fetched = await Promise.all(planned.map((p) => (p.tiles.length
      ? this.source.blocks(p.asset.href, p.li, p.header.levels[p.li], p.tiles) : Promise.resolve(new Map<string, Uint8Array>()))));
    const rasters: Partial<Record<AssetRole, JobRaster>> = {};
    planned.forEach((p, i) => { rasters[p.role] = jobRaster(p.asset, p.header, p.li, p.grid, fetched[i]); });
    return { rasters, servedM: first.g.resX };
  }

  /** Every file tile of the region at the overview nearest a ground resolution, with the overview's place on the
   * ground: what counting over the whole box reads. */
  async regionFiles<R extends AssetRole>(roles: readonly R[], ground: number): Promise<Record<R, AreaRaster>> {
    const read = await Promise.all(roles.map(async (role) => {
      const asset = this.scene.assets[role];
      if (!asset) throw new Error(`this scene has no ${role} file`);
      const { header, grids, clip } = await this.open(asset, role);
      const li = chooseLevel(ground, grids);
      const g = grids[li];
      const tiles = blocksFor(clip[li], g);
      const bytes = tiles.length ? await this.source.blocks(asset.href, li, header.levels[li], tiles) : new Map<string, Uint8Array>();
      const raster: AreaRaster = { ...jobRaster(asset, header, li, new Float64Array(0), bytes), x0: g.x0, y0: g.y0, resX: g.resX, resY: g.resY };
      return [role, raster] as const;
    }));
    return Object.fromEntries(read) as Record<R, AreaRaster>;
  }

  /** The values under a point from file tiles already read (the finest overview read there), for the value under
   * the cursor; null where nothing has been read. Never fetches: a file not yet opened is left out, except the
   * mask, opened when the scene was chosen. */
  async probe(lat: number, lon: number, mode: Mode): Promise<SceneReading | null> {
    const roles = probeRoles(mode).filter((r) => this.scene.assets[r] && (r === "scl" || this.opened.has((this.scene.assets[r] as SceneAsset).href)));
    const found = (await Promise.all(roles.map((role) => this.cachedPixel(role, lat, lon)))).filter((f) => f !== null);
    if (found.length === 0) return null;
    const rasters: Partial<Record<AssetRole, CutRequest>> = {};
    const resM: Partial<Record<AssetRole, number>> = {};
    const nodata: Partial<Record<AssetRole, number>> = {};
    for (const f of found) { rasters[f.role] = f.pixel; resM[f.role] = f.resM; nodata[f.role] = f.nodata; }
    const done = await this.renderer.probe({ rasters });
    return { values: done.values, resM, nodata };
  }

  /** The finest overview of one file whose tile under the point has been read, and the pixel there as a 1 × 1
   * window to cut. */
  private async cachedPixel(role: AssetRole, lat: number, lon: number): Promise<{ role: AssetRole; pixel: CutRequest; resM: number; nodata: number } | null> {
    const asset = this.scene.assets[role] as SceneAsset;
    const { header, grids } = await this.open(asset, role);
    const { e, n } = toUtm(lat, lon, this.scene.zone);
    for (let li = 0; li < grids.length; li++) {
      const g = grids[li];
      const col = Math.floor((e - g.x0) / g.resX), row = Math.floor((g.y0 - n) / g.resY);
      if (col < 0 || row < 0 || col >= g.width || row >= g.height) return null;
      const tx = Math.floor(col / g.tileWidth), ty = Math.floor(row / g.tileHeight);
      const bytes = this.source.peek(asset.href, li, tx, ty);
      if (!bytes) continue;
      const l = header.levels[li];
      return { role, resM: g.resX, nodata: header.nodata ?? 0, pixel: { file: `${asset.href}|${li}`, key: `${tx},${ty}`, bytes,
        window: { col0: col, row0: row, col1: col, row1: row }, width: l.width, height: l.height,
        tileWidth: l.tileWidth, tileHeight: l.tileHeight, samples: l.samples, bytesPerSample: l.bytesPerSample, predictor: l.predictor } };
    }
    return null;
  }

  /** Which overview of one file a tile reads, and which of its file tiles, clipped to the region. */
  private async plan(role: AssetRole, rect: GeoRect, ground: number): Promise<Planned> {
    const asset = this.scene.assets[role] as SceneAsset;
    const { header, grids, clip } = await this.open(asset, role);
    const li = chooseLevel(ground, grids);
    const g = grids[li];
    const grid = controlGrid(rect, this.scene.zone, g);
    return { role, asset, header, li, g, grid, tiles: blocksFor(intersectWindows(sourceWindow(grid, g), clip[li]), g) };
  }

  /** A file's header, checked against the catalogue and the layout its role needs, with each overview's grid and
   * the region's window on it. */
  private open(asset: SceneAsset, role: AssetRole): Promise<Opened> {
    const hit = this.opened.get(asset.href);
    if (hit) return hit;
    const want = LAYOUT[role];
    const made = this.source.header(asset.href, asset.fileSize).then((header) => {
      const full = header.levels[0];
      if (full.width !== asset.width || full.height !== asset.height || header.levels.some((l) => l.samples !== want.samples || l.bytesPerSample !== want.bytesPerSample)) {
        throw new TiffProfileError("the file does not match what the catalogue says about it");
      }
      const grids = levelGrids(asset.affine, header.levels.map((l) => [l.width, l.height, l.tileWidth] as const));
      const clip = grids.map((g) => sourceWindow(controlGrid(this.region, this.scene.zone, g), g));
      return { header, grids, clip };
    });
    made.catch(() => this.opened.delete(asset.href));
    this.opened.set(asset.href, made);
    return made;
  }
}

function jobRaster(asset: SceneAsset, header: CogHeader, li: number, grid: Float64Array, bytes: Map<string, Uint8Array>): JobRaster {
  const level = header.levels[li];
  return {
    file: `${asset.href}|${li}`, width: level.width, height: level.height, tileWidth: level.tileWidth, tileHeight: level.tileHeight,
    samples: level.samples, bytesPerSample: level.bytesPerSample, predictor: level.predictor, nodata: header.nodata ?? 0,
    scale: asset.scale, offset: asset.offset, blocks: [...bytes].map(([key, b]) => ({ key, bytes: b })), grid,
  };
}
