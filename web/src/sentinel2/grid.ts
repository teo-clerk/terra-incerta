// Where a Cesium tile's pixels fall in a Sentinel-2 file: which overview to read, the exact UTM position of a 9 × 9
// grid of points across the tile (Krüger, utm.ts), and between them a bilinear map that stays within a twentieth
// of a source pixel. Pixel coordinates here are continuous with integers at pixel centres.

import { toUtm, type UtmZone } from "./utm";

export interface GeoRect {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** A north-up affine: (x0, y0) is the outer corner of the top-left pixel, ``res`` metres per pixel. */
export interface Affine {
  x0: number;
  y0: number;
  res: number;
}

/** One overview of one file, georeferenced. */
export interface LevelGrid {
  width: number;
  height: number;
  tileWidth: number;
  tileHeight: number;
  x0: number;
  y0: number;
  resX: number;
  resY: number;
}

export interface Window {
  col0: number;
  row0: number;
  col1: number;
  row1: number;
}

const CONTROL = 9;
/** The overview may be this much coarser than the tile it fills: a tile of 30 m pixels is drawn from 40 m data. */
const COARSER = 1.5;
const A = 6_378_137;
const E2 = 0.00669437999014;

/** A STAC ``proj:transform`` [res, 0, x0, 0, −res, y0]; null unless north-up with square pixels. */
export function affineFrom(t: readonly number[]): Affine | null {
  if (t.length < 6 || !t.slice(0, 6).every(Number.isFinite)) return null;
  const [a, b, c, d, e, f] = t;
  if (b !== 0 || d !== 0 || a <= 0 || e !== -a) return null;
  return { x0: c, y0: f, res: a };
}

/** Every overview's grid: GDAL gives an overview the full image's extent over its own size in pixels. */
export function levelGrids(full: Affine, levels: readonly (readonly [width: number, height: number, tile: number])[]): LevelGrid[] {
  const [w0, h0] = levels[0];
  return levels.map(([width, height, tile]) => ({
    width, height, tileWidth: tile, tileHeight: tile, x0: full.x0, y0: full.y0,
    resX: (full.res * w0) / width, resY: (full.res * h0) / height,
  }));
}

/** Metres per degree of longitude at a latitude, on WGS 84. */
export function metresPerDegreeLon(lat: number): number {
  const phi = (lat * Math.PI) / 180;
  return ((Math.PI / 180) * A * Math.cos(phi)) / Math.sqrt(1 - E2 * Math.sin(phi) ** 2);
}

/** Ground metres per pixel of a tile, east to west at its middle latitude. */
export function tileGroundResolution(rect: GeoRect, tilePx: number): number {
  return ((rect.east - rect.west) * metresPerDegreeLon((rect.north + rect.south) / 2)) / tilePx;
}

/** The coarsest overview whose pixels are at most 1.5 times the tile's; full resolution when none is. */
export function chooseLevel(groundRes: number, levels: readonly LevelGrid[]): number {
  let best = 0;
  levels.forEach((g, i) => { if (g.resX <= COARSER * groundRes) best = i; });
  return best;
}

/** Source pixel positions (col, row interleaved) of a 9 × 9 grid spanning the tile's outer edges. */
export function controlGrid(rect: GeoRect, zone: UtmZone, g: LevelGrid): Float64Array {
  const out = new Float64Array(CONTROL * CONTROL * 2);
  for (let j = 0; j < CONTROL; j++) {
    const lat = rect.north - (j / (CONTROL - 1)) * (rect.north - rect.south);
    for (let i = 0; i < CONTROL; i++) {
      const lon = rect.west + (i / (CONTROL - 1)) * (rect.east - rect.west);
      const { e, n } = toUtm(lat, lon, zone);
      const k = (j * CONTROL + i) * 2;
      out[k] = (e - g.x0) / g.resX - 0.5;
      out[k + 1] = (g.y0 - n) / g.resY - 0.5;
    }
  }
  return out;
}

/** The source position of output pixel (px, py)'s centre, interpolated between control points, written to
 * out[o] (column) and out[o + 1] (row): the drawing loops call this for every pixel, so it allocates nothing. */
export function sampleGridInto(grid: Float64Array, tilePx: number, px: number, py: number, out: Float64Array, o = 0): void {
  const step = tilePx / (CONTROL - 1);
  const fx = (px + 0.5) / step, fy = (py + 0.5) / step;
  const i = Math.min(CONTROL - 2, Math.floor(fx)), j = Math.min(CONTROL - 2, Math.floor(fy));
  const u = fx - i, v = fy - j;
  const k00 = (j * CONTROL + i) * 2, k10 = k00 + 2, k01 = k00 + CONTROL * 2, k11 = k01 + 2;
  const w00 = (1 - u) * (1 - v), w10 = u * (1 - v), w01 = (1 - u) * v, w11 = u * v;
  out[o] = w00 * grid[k00] + w10 * grid[k10] + w01 * grid[k01] + w11 * grid[k11];
  out[o + 1] = w00 * grid[k00 + 1] + w10 * grid[k10 + 1] + w01 * grid[k01 + 1] + w11 * grid[k11 + 1];
}

/** Source positions of a tile's pixels row by row, as sampleGridInto gives them, for several grids at once, at a
 * fraction of the cost: each grid is interpolated down to the row once (``row``), then across it per pixel with one
 * multiply per coordinate (``at``). The drawing loops call ``at`` for every pixel: it allocates nothing. */
export class GridRows {
  private readonly step: number;
  private readonly cell: Int32Array;
  private readonly frac: Float64Array;
  /** Per grid, the control column positions interpolated down to the current row: CONTROL × (col, row). */
  private readonly line: Float64Array;

  constructor(private readonly grids: readonly Float64Array[], tilePx: number) {
    const step = tilePx / (CONTROL - 1);
    this.cell = new Int32Array(tilePx);
    this.frac = new Float64Array(tilePx);
    for (let px = 0; px < tilePx; px++) {
      const fx = (px + 0.5) / step;
      const i = Math.min(CONTROL - 2, Math.floor(fx));
      this.cell[px] = i * 2;
      this.frac[px] = fx - i;
    }
    this.line = new Float64Array(grids.length * CONTROL * 2);
    this.step = step;
  }

  /** Interpolates every grid down to output row ``py``. */
  row(py: number): void {
    const fy = (py + 0.5) / this.step;
    const j = Math.min(CONTROL - 2, Math.floor(fy));
    const v = fy - j;
    for (let g = 0; g < this.grids.length; g++) {
      const grid = this.grids[g], base = g * CONTROL * 2;
      for (let k = 0; k < CONTROL * 2; k++) this.line[base + k] = (1 - v) * grid[j * CONTROL * 2 + k] + v * grid[(j + 1) * CONTROL * 2 + k];
    }
  }

  /** Writes pixel ``px`` of the current row's source position on grid g to out[2g] (column) and out[2g + 1] (row). */
  at(px: number, out: Float64Array): void {
    const k = this.cell[px], u = this.frac[px], line = this.line;
    for (let g = 0, base = 0; g < this.grids.length; g++, base += CONTROL * 2) {
      out[2 * g] = (1 - u) * line[base + k] + u * line[base + k + 2];
      out[2 * g + 1] = (1 - u) * line[base + k + 1] + u * line[base + k + 3];
    }
  }
}

/** The source position of output pixel (px, py)'s centre, interpolated between control points. */
export function sampleGrid(grid: Float64Array, tilePx: number, px: number, py: number): [number, number] {
  const out = new Float64Array(2);
  sampleGridInto(grid, tilePx, px, py, out);
  return [out[0], out[1]];
}

/** The source pixels a tile needs, one pixel of margin for bilinear sampling, clamped to the image. */
export function sourceWindow(grid: Float64Array, g: Pick<LevelGrid, "width" | "height">): Window {
  let c0 = Infinity, r0 = Infinity, c1 = -Infinity, r1 = -Infinity;
  for (let k = 0; k < grid.length; k += 2) {
    c0 = Math.min(c0, grid[k]); c1 = Math.max(c1, grid[k]);
    r0 = Math.min(r0, grid[k + 1]); r1 = Math.max(r1, grid[k + 1]);
  }
  return {
    col0: Math.max(0, Math.floor(c0) - 1), row0: Math.max(0, Math.floor(r0) - 1),
    col1: Math.min(g.width - 1, Math.ceil(c1) + 1), row1: Math.min(g.height - 1, Math.ceil(r1) + 1),
  };
}

/** The file tiles covering a window, row by row; none when the window is off the image. */
export function blocksFor(w: Window, g: LevelGrid): { tx: number; ty: number }[] {
  if (w.col1 < w.col0 || w.row1 < w.row0) return [];
  const out: { tx: number; ty: number }[] = [];
  for (let ty = Math.floor(w.row0 / g.tileHeight); ty <= Math.floor(w.row1 / g.tileHeight); ty++) {
    for (let tx = Math.floor(w.col0 / g.tileWidth); tx <= Math.floor(w.col1 / g.tileWidth); tx++) out.push({ tx, ty });
  }
  return out;
}

/** The pixels two windows share; empty (col1 < col0) when they do not meet. */
export function intersectWindows(a: Window, b: Window): Window {
  return { col0: Math.max(a.col0, b.col0), row0: Math.max(a.row0, b.row0), col1: Math.min(a.col1, b.col1), row1: Math.min(a.row1, b.row1) };
}
