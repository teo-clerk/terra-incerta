// From a file's pixels to one Cesium tile's RGBA, row by row from the top (north). Pure, so the same code runs in
// the worker and in the unit tests. True colour is the scene's own 8-bit picture (TCI); vegetation and infrared are
// computed from the 16-bit bands, each band sampled on its own grid (10 m and 20 m files have different overviews).
// Each file comes as a patch: the window its tile samples in one dense array (patch.ts), so a read is an index.

import { HATCH_GAP, HATCH_STRIPE, hatchAt, ndvi, reflectance, stretchLut, type Mode } from "./bands";
import { NO_EVIDENCE } from "./choose";
import { GridRows } from "./grid";
import { NDVI_RAMP, rampIndex, rampLut } from "./palette";
import { PatchReader, type Patch } from "./patch";
import { nbr, NO_EVIDENCE_HERE, NOT_MEASURED, SEVERITY, verdict } from "./severity";
import type { AssetRole } from "./stac";

/** One file at one overview, ready to draw: its patch under the tile, and the tile's control grid on it. */
export interface Plane {
  patch: Patch;
  nodata: number;
  scale: number;
  offset: number;
  grid: Float64Array;
}

export type Planes = Partial<Record<AssetRole, Plane>>;

/** True colour: the picture's own 8-bit bands, bilinear over the neighbours that hold data. Its values run 1 to 255
 * with 0 kept for no data, band by band (ESA, Sentinel-2 MSI definitions), so a pixel with any band at 0 is no data. */
function trueColour(visual: Plane, tilePx: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(tilePx * tilePx * 4);
  const { data, cols, rows, col0, row0, samples: n } = visual.patch;
  const nd = visual.nodata;
  const pos = new Float64Array(2);
  const across = new GridRows([visual.grid], tilePx);
  /** A pixel's first sample in the patch, or −1 outside it or where it has no data. */
  const at = (c: number, r: number): number => {
    if (c < 0 || r < 0 || c >= cols || r >= rows) return -1;
    const k = (r * cols + c) * n;
    const a = data[k], b = data[k + 1], d = data[k + 2];
    return a === 0 || b === 0 || d === 0 || a === nd || b === nd || d === nd ? -1 : k;
  };
  const mix = (k: number, w: number, s: number): number => (w > 0 ? data[k + s] * w : 0);
  for (let py = 0; py < tilePx; py++) {
    across.row(py);
    for (let px = 0; px < tilePx; px++) {
      across.at(px, pos);
      const c = pos[0] - col0, r = pos[1] - row0;
      const cf = Math.floor(c), rf = Math.floor(r);
      const u = c - cf, v = r - rf;
      const k00 = at(cf, rf), k10 = at(cf + 1, rf), k01 = at(cf, rf + 1), k11 = at(cf + 1, rf + 1);
      // The nearest pixel decides whether there is data here at all; neighbours only blend.
      if ((u < 0.5 ? (v < 0.5 ? k00 : k01) : (v < 0.5 ? k10 : k11)) < 0) continue;
      const w00 = k00 < 0 ? 0 : (1 - u) * (1 - v), w10 = k10 < 0 ? 0 : u * (1 - v);
      const w01 = k01 < 0 ? 0 : (1 - u) * v, w11 = k11 < 0 ? 0 : u * v;
      const w = w00 + w10 + w01 + w11;
      const o = (py * tilePx + px) * 4;
      for (let s = 0; s < 3; s++) out[o + s] = (mix(k00, w00, s) + mix(k10, w10, s) + mix(k01, w01, s) + mix(k11, w11, s)) / w;
      out[o + 3] = 255;
    }
  }
  return out;
}

/** The distinct control grids among a view's planes (bands of one resolution share one), so each output pixel's
 * source position is interpolated once per grid rather than once per band. */
function gridSlots(planes: readonly Plane[]): { slots: number[]; grids: Float64Array[] } {
  const grids: Float64Array[] = [];
  const slots = planes.map((r) => {
    const i = grids.findIndex((g) => g.length === r.grid.length && g.every((v, k) => v === r.grid[k]));
    if (i >= 0) return i;
    grids.push(r.grid);
    return grids.length - 1;
  });
  return { slots, grids };
}

const readers = (planes: readonly Plane[]) => planes.map((p) => new PatchReader(p.patch, p.nodata));

let ndviLut: Uint8Array | null = null;

function vegetation(r: Required<Pick<Planes, "red" | "nir" | "scl">>, tilePx: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(tilePx * tilePx * 4);
  const { slots: [sr, sn, sc], grids } = gridSlots([r.red, r.nir, r.scl]);
  const pos = new Float64Array(grids.length * 2);
  const rows = new GridRows(grids, tilePx);
  const [red, nir, scl] = readers([r.red, r.nir, r.scl]);
  const lut = (ndviLut ??= rampLut(NDVI_RAMP.stops));
  for (let py = 0; py < tilePx; py++) {
    rows.row(py);
    for (let px = 0; px < tilePx; px++) {
      const k = (py * tilePx + px) * 4;
      rows.at(px, pos);
      // The mask's class from its nearest pixel: classes are not blended.
      const c = scl.value(Math.round(pos[2 * sc]), Math.round(pos[2 * sc + 1]), 0);
      if (c === r.scl.nodata) continue;
      if (NO_EVIDENCE.has(c)) { out.set(hatchAt(px, py) ? HATCH_STRIPE : HATCH_GAP, k); continue; }
      const dr = red.bilinear(pos[2 * sr], pos[2 * sr + 1], 0), dn = nir.bilinear(pos[2 * sn], pos[2 * sn + 1], 0);
      if (dr === r.red.nodata || dn === r.nir.nodata) continue;
      const v = ndvi(reflectance(dr, r.red.scale, r.red.offset), reflectance(dn, r.nir.scale, r.nir.offset));
      if (v === null) continue;
      const i = rampIndex(NDVI_RAMP.stops, v) * 3;
      out[k] = lut[i];
      out[k + 1] = lut[i + 1];
      out[k + 2] = lut[i + 2];
      out[k + 3] = 255;
    }
  }
  return out;
}

function infrared(r: Required<Pick<Planes, "swir22" | "nir08" | "red">>, tilePx: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(tilePx * tilePx * 4);
  const bands = [r.swir22, r.nir08, r.red];
  const { slots, grids } = gridSlots(bands);
  const pos = new Float64Array(grids.length * 2);
  const rows = new GridRows(grids, tilePx);
  const read = readers(bands);
  const luts = bands.map((b) => stretchLut(b.scale, b.offset));
  for (let py = 0; py < tilePx; py++) {
    rows.row(py);
    for (let px = 0; px < tilePx; px++) {
      rows.at(px, pos);
      const k = (py * tilePx + px) * 4;
      let ok = true;
      for (let q = 0; q < 3 && ok; q++) {
        const dn = read[q].bilinear(pos[2 * slots[q]], pos[2 * slots[q] + 1], 0);
        if (dn === bands[q].nodata) ok = false;
        else out[k + q] = luts[q][Math.min(65535, Math.round(dn))];
      }
      out[k + 3] = ok ? 255 : 0;
    }
  }
  return out;
}

type BurnBands = Required<Pick<Planes, "nir08" | "swir22" | "scl">>;
const SEVERITY_RGBA = SEVERITY.map((c) => [...c.rgb, c.alpha]);

/** The burn ratio of one scene at a pixel's place on each band's grid; undefined where a band has no data. */
function burnRatioAt(b: BurnBands, nir08: PatchReader, swir22: PatchReader, pos: Float64Array, sn: number, ss: number): number | null | undefined {
  const dn = nir08.bilinear(pos[2 * sn], pos[2 * sn + 1], 0), ds = swir22.bilinear(pos[2 * ss], pos[2 * ss + 1], 0);
  if (dn === b.nir08.nodata || ds === b.swir22.nodata) return undefined;
  return nbr(reflectance(dn, b.nir08.scale, b.nir08.offset), reflectance(ds, b.swir22.scale, b.swir22.offset));
}

/** Two scenes of one tile share their grids, so a pixel is the same ground in both. */
function severity(after: BurnBands, before: BurnBands, tilePx: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(tilePx * tilePx * 4);
  const list = [after.nir08, after.swir22, after.scl, before.nir08, before.swir22, before.scl];
  const { slots, grids } = gridSlots(list);
  const pos = new Float64Array(grids.length * 2);
  const rows = new GridRows(grids, tilePx);
  const s = readers(list);
  const cls = (q: number) => s[q].value(Math.round(pos[2 * slots[q]]), Math.round(pos[2 * slots[q] + 1]), 0);
  for (let py = 0; py < tilePx; py++) {
    rows.row(py);
    for (let px = 0; px < tilePx; px++) {
      const k = (py * tilePx + px) * 4;
      rows.at(px, pos);
      const ca = cls(2), cb = cls(5);
      if (ca === after.scl.nodata || cb === before.scl.nodata) continue;
      // The masks first: under a cloud in either picture the bands are not read.
      const quick = verdict(cb, ca, 0, 0);
      if (quick === NO_EVIDENCE_HERE) { out.set(hatchAt(px, py) ? HATCH_STRIPE : HATCH_GAP, k); continue; }
      if (quick === NOT_MEASURED) continue;
      const na = burnRatioAt(after, s[0], s[1], pos, slots[0], slots[1]);
      const nb = burnRatioAt(before, s[3], s[4], pos, slots[3], slots[4]);
      if (na === undefined || nb === undefined) continue;
      const v = verdict(cb, ca, nb, na);
      if (v >= 0) out.set(SEVERITY_RGBA[v], k);
    }
  }
  return out;
}

let padScratch: { queue: Int32Array; reached: Uint8Array } | null = null;

/** The globe filters each layer's texture linearly and, zoomed out, from mipmaps that average it down: a
 * see-through pixel's colour is blended into its drawn neighbours. Left black, it draws a dark rim along the
 * picture's edge, wider the further out the camera. So every see-through pixel takes the colour of the nearest
 * drawn one (still see-through), found breadth first from the drawn pixels, and the edge only fades. In place, on
 * the buffer this module has just drawn. */
export function padEdges(out: Uint8ClampedArray, tilePx: number): Uint8ClampedArray {
  const n = tilePx * tilePx;
  // The queue and marks are kept between tiles (a worker draws one at a time): 320 kB not made anew per tile.
  if (!padScratch || padScratch.queue.length !== n) padScratch = { queue: new Int32Array(n), reached: new Uint8Array(n) };
  const { queue, reached } = padScratch;
  reached.fill(0);
  let head = 0, tail = 0;
  for (let i = 0; i < n; i++) if (out[i * 4 + 3] > 0) { reached[i] = 1; queue[tail++] = i; }
  if (tail === 0 || tail === n) return out;
  while (head < tail) {
    const i = queue[head++];
    const x = i % tilePx, y = (i - x) / tilePx;
    for (let d = 0; d < 4; d++) {
      const j = d === 0 ? (x > 0 ? i - 1 : -1) : d === 1 ? (x < tilePx - 1 ? i + 1 : -1) : d === 2 ? (y > 0 ? i - tilePx : -1) : (y < tilePx - 1 ? i + tilePx : -1);
      if (j < 0 || reached[j]) continue;
      reached[j] = 1;
      out[j * 4] = out[i * 4];
      out[j * 4 + 1] = out[i * 4 + 1];
      out[j * 4 + 2] = out[i * 4 + 2];
      queue[tail++] = j;
    }
  }
  return out;
}

/** The RGBA of one Cesium tile, top row first, from each file's patch. Severity also takes the picture before
 * (``prior``). */
export function renderPlanes(mode: Mode, planes: Planes, tilePx: number, prior?: Planes): Uint8ClampedArray {
  const { visual, red, nir, scl, swir22, nir08 } = planes;
  if (mode === "true" && visual) return padEdges(trueColour(visual, tilePx), tilePx);
  if (mode === "vegetation" && red && nir && scl) return padEdges(vegetation({ red, nir, scl }, tilePx), tilePx);
  if (mode === "infrared" && swir22 && nir08 && red) return padEdges(infrared({ swir22, nir08, red }, tilePx), tilePx);
  if (mode === "severity" && nir08 && swir22 && scl && prior?.nir08 && prior.swir22 && prior.scl) {
    return padEdges(severity({ nir08, swir22, scl }, { nir08: prior.nir08, swir22: prior.swir22, scl: prior.scl }, tilePx), tilePx);
  }
  throw new Error(`the ${mode} view needs files this tile was not given`);
}
