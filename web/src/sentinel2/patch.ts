// A file's pixels under one Cesium tile, gathered into one dense array (a patch) before drawing: the window the tile
// samples, cut from the decoded file tiles it overlaps. Each read is then an index, with no tile lookup per pixel.
// Pure, so the same code runs in the workers and the unit tests.

import type { Window } from "./grid";

export type Decoded = Uint8Array | Uint16Array;

/** A rectangle of one file's pixels at one overview, samples interleaved, row by row. */
export interface Piece {
  col0: number;
  row0: number;
  cols: number;
  rows: number;
  data: Decoded;
}

/** One file's window as a dense array, nodata where no file tile was read. */
export interface Patch extends Piece {
  samples: number;
}

/** Where a file tile sits in its overview, and the overview's size. */
export interface TilePlace {
  /** "tx,ty" */
  key: string;
  width: number;
  height: number;
  tileWidth: number;
  tileHeight: number;
  samples: number;
}

/** The most one file's patch may hold, in bytes. An honest patch is about 1 MB (a tile's window) to 7 MB (counting
 * over a 30 km box at 40 m); a window stretched over a sparse tile table could ask for hundreds. */
export const PATCH_BYTES_MAX = 96 * 1024 * 1024;

/** A window's size in pixels; 0 when empty. */
export const windowSize = (w: Window): { cols: number; rows: number } =>
  ({ cols: Math.max(0, w.col1 - w.col0 + 1), rows: Math.max(0, w.row1 - w.row0 + 1) });

/** Refuses a patch over PATCH_BYTES_MAX before it is made. */
export function checkPatch(cols: number, rows: number, samples: number, bytesPerSample: 1 | 2): void {
  const bytes = cols * rows * samples * bytesPerSample;
  if (!(bytes <= PATCH_BYTES_MAX)) throw new Error(`a file's window would take ${Math.round(bytes / 2 ** 20)} MB, more than the ${PATCH_BYTES_MAX / 2 ** 20} MB one may`);
}

/** The part of a window inside one decoded file tile, copied out (the cache keeps its own); null when they do not
 * meet. */
export function cutPiece(pixels: Decoded, at: TilePlace, window: Window): Piece | null {
  const [tx, ty] = at.key.split(",").map(Number);
  const bx = tx * at.tileWidth, by = ty * at.tileHeight;
  const col0 = Math.max(window.col0, bx), row0 = Math.max(window.row0, by);
  const col1 = Math.min(window.col1, bx + at.tileWidth - 1, at.width - 1);
  const row1 = Math.min(window.row1, by + at.tileHeight - 1, at.height - 1);
  if (!(col1 >= col0 && row1 >= row0)) return null;
  const cols = col1 - col0 + 1, rows = row1 - row0 + 1, n = at.samples;
  const data = pixels instanceof Uint16Array ? new Uint16Array(cols * rows * n) : new Uint8Array(cols * rows * n);
  for (let r = 0; r < rows; r++) {
    const from = ((row0 - by + r) * at.tileWidth + (col0 - bx)) * n;
    data.set(pixels.subarray(from, from + cols * n), r * cols * n);
  }
  return { col0, row0, cols, rows, data };
}

/** Lays pieces into one window, nodata elsewhere, in the file's own sample size (an 8-bit file's patch is half the
 * size). A piece reaching outside the window, or of another sample size, is left out: pieces are cut from the window
 * they are laid in, from the same file. */
export function assemble(window: Window, samples: number, nodata: number, pieces: readonly Piece[], bytesPerSample: 1 | 2): Patch {
  const { cols, rows } = windowSize(window);
  checkPatch(cols, rows, samples, bytesPerSample);
  if (!(Number.isInteger(nodata) && nodata >= 0 && nodata < 256 ** bytesPerSample)) throw new Error(`no data value ${nodata} does not fit ${8 * bytesPerSample}-bit samples`);
  const data = bytesPerSample === 1 ? new Uint8Array(cols * rows * samples) : new Uint16Array(cols * rows * samples);
  if (nodata !== 0) data.fill(nodata);
  for (const p of pieces) {
    const inside = p.col0 >= window.col0 && p.row0 >= window.row0 && p.col0 + p.cols <= window.col0 + cols && p.row0 + p.rows <= window.row0 + rows;
    if (!inside || p.data.length !== p.cols * p.rows * samples || p.data.BYTES_PER_ELEMENT !== bytesPerSample) continue;
    const line = p.cols * samples;
    for (let r = 0; r < p.rows; r++) data.set(p.data.subarray(r * line, (r + 1) * line), ((p.row0 - window.row0 + r) * cols + (p.col0 - window.col0)) * samples);
  }
  return { col0: window.col0, row0: window.row0, cols, rows, samples, data };
}

/** Reads of one patch in the file's own pixel coordinates (integers at pixel centres). */
export class PatchReader {
  constructor(readonly patch: Patch, readonly nodata: number) {}

  /** The value of sample ``s`` at an integer pixel; nodata outside the window. */
  value(col: number, row: number, s: number): number {
    const p = this.patch;
    const c = col - p.col0, r = row - p.row0;
    if (c < 0 || r < 0 || c >= p.cols || r >= p.rows) return this.nodata;
    return p.data[(r * p.cols + c) * p.samples + s];
  }

  /** Bilinear between the four pixel centres around a point, over those that hold data. The nearest pixel decides
   * whether there is data here at all, so the picture's edge is not smeared a pixel outward. Called for every output
   * pixel: it builds nothing. */
  bilinear(col: number, row: number, s: number): number {
    const c0 = Math.floor(col), r0 = Math.floor(row);
    const u = col - c0, v = row - r0;
    const nd = this.nodata;
    const p = this.patch;
    const x = c0 - p.col0, y = r0 - p.row0;
    let a: number, b: number, c: number, d: number;
    if (x >= 0 && y >= 0 && x + 1 < p.cols && y + 1 < p.rows) {
      // All four inside the window, the usual case: one check, then indexes.
      const n = p.samples, k = (y * p.cols + x) * n + s, down = p.cols * n;
      a = p.data[k]; b = p.data[k + n]; c = p.data[k + down]; d = p.data[k + down + n];
    } else {
      a = this.value(c0, r0, s); b = this.value(c0 + 1, r0, s); c = this.value(c0, r0 + 1, s); d = this.value(c0 + 1, r0 + 1, s);
    }
    const nearest = u < 0.5 ? (v < 0.5 ? a : c) : (v < 0.5 ? b : d);
    if (nearest === nd) return nd;
    const wa = a === nd ? 0 : (1 - u) * (1 - v), wb = b === nd ? 0 : u * (1 - v);
    const wc = c === nd ? 0 : (1 - u) * v, wd = d === nd ? 0 : u * v;
    const w = wa + wb + wc + wd;
    return (a * wa + b * wb + c * wc + d * wd) / w;
  }
}
