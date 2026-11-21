import { describe, expect, it } from "vitest";
import { HATCH_GAP, HATCH_STRIPE, hatchAt, stretch, type Mode } from "./bands";
import { affineFrom, controlGrid, levelGrids, sourceWindow, type GeoRect } from "./grid";
import { NDVI_RAMP, rampColour } from "./palette";
import { assemble, cutPiece, PatchReader, type Piece } from "./patch";
import { padEdges, renderPlanes, type Plane, type Planes } from "./render";
import { Sampler, type Raster } from "./sampler";
import { SEVERITY } from "./severity";
import type { AssetRole } from "./stac";
import { toUtm, utmFromEpsg } from "./utm";

type Rasters = Partial<Record<AssetRole, Raster>>;

/** Decoded file tiles as the patch their tile samples: what a worker lays from the pieces it is sent. */
function planeFromBlocks(r: Raster): Plane {
  const window = sourceWindow(r.grid, r);
  const place = { width: r.width, height: r.height, tileWidth: r.tileWidth, tileHeight: r.tileHeight, samples: r.samples };
  const pieces = [...r.blocks].map(([key, pixels]) => cutPiece(pixels, { key, ...place }, window)).filter((p): p is Piece => p !== null);
  const bytesPerSample = [...r.blocks.values()][0] instanceof Uint16Array ? 2 : 1;
  return { patch: assemble(window, r.samples, r.nodata, pieces, bytesPerSample), nodata: r.nodata, scale: r.scale, offset: r.offset, grid: r.grid };
}

const toPlanes = (rasters: Rasters): Planes => Object.fromEntries(Object.entries(rasters).map(([role, r]) => [role, planeFromBlocks(r)]));

/** One Cesium tile drawn from decoded file tiles. */
function renderTile(mode: Mode, rasters: Rasters, tilePx: number, prior?: Rasters): Uint8ClampedArray {
  return renderPlanes(mode, toPlanes(rasters), tilePx, prior ? toPlanes(prior) : undefined);
}

const ZONE = utmFromEpsg(32633)!;
/** A 3-band 8-bit file of 64 × 64 px at 10 m, two 32 px tiles across: left tiles red, right tiles green, a nodata
 * hole at the top left corner. */
function picture(): { raster: Omit<Raster, "grid">; affine: ReturnType<typeof affineFrom> } {
  const tw = 32;
  const blocks = new Map<string, Uint8Array>();
  for (const [tx, ty] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const b = new Uint8Array(tw * tw * 3);
    for (let i = 0; i < tw * tw; i++) {
      b.set(tx === 0 ? [200, 30, 30] : [30, 200, 30], i * 3);
      if (tx === 0 && ty === 0 && i % tw < 4 && Math.floor(i / tw) < 4) b.set([0, 0, 0], i * 3);
    }
    blocks.set(`${tx},${ty}`, b);
  }
  return {
    raster: { width: 64, height: 64, tileWidth: tw, tileHeight: tw, samples: 3, nodata: 0, scale: 1, offset: 0, blocks },
    affine: affineFrom([10, 0, 300_000, 0, -10, 4_640_000]),
  };
}

describe("sampling decoded tiles", () => {
  it("reads a pixel from the right tile, and nodata outside the file or in a missing tile", () => {
    const { raster } = picture();
    const s = new Sampler({ ...raster, grid: new Float64Array(0) });
    expect(s.value(40, 10, 1)).toBe(200);
    expect(s.value(10, 40, 0)).toBe(200);
    expect(s.value(-1, 0, 0)).toBe(0);
    expect(s.value(64, 0, 0)).toBe(0);
    const partial = new Sampler({ ...raster, blocks: new Map([...raster.blocks].slice(0, 1)), grid: new Float64Array(0) });
    expect(partial.value(40, 40, 0)).toBe(0);
  });

  it("gathers the window a tile samples into one patch, and blends there bilinearly, ignoring nodata neighbours", () => {
    const { raster } = picture();
    // A control grid over the whole file: the window is all 64 × 64 px, across the four file tiles.
    const grid = new Float64Array(9 * 9 * 2);
    for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) grid.set([i * 8 - 0.5 + 0.5, j * 8 - 0.5 + 0.5], (j * 9 + i) * 2);
    const plane = planeFromBlocks({ ...raster, grid });
    expect([plane.patch.col0, plane.patch.row0, plane.patch.cols, plane.patch.rows]).toEqual([0, 0, 64, 64]);
    const s = new PatchReader(plane.patch, 0);
    expect(s.bilinear(31.5, 10, 0)).toBeCloseTo((200 + 30) / 2); // across the red/green seam
    expect(s.bilinear(3.5, 2, 0)).toBe(200); // half the neighbours are the nodata hole
    expect(s.bilinear(1, 1, 0)).toBe(0);
  });
});

describe("drawing a Cesium tile from a scene", () => {
  it("draws true colour north-up and leaves pixels off the file transparent", () => {
    const { raster, affine } = picture();
    const grids = levelGrids(affine!, [[64, 64, 32]]);
    // A tile covering the file and some ground to its east.
    const sw = { lat: 41.9, lon: 12.6 };
    const ne = { lat: 41.9 + 0.005, lon: 12.6 + 0.012 };
    const c = toUtm(sw.lat, sw.lon, ZONE);
    const shifted = levelGrids(affineFrom([10, 0, c.e, 0, -10, c.n + 640])!, [[64, 64, 32]]);
    const rect: GeoRect = { west: sw.lon, south: sw.lat, east: ne.lon, north: ne.lat };
    const rgba = renderTile("true", { visual: { ...raster, grid: controlGrid(rect, ZONE, shifted[0]) } }, 32);
    expect(grids[0].resX).toBe(10);
    expect(rgba.length).toBe(32 * 32 * 4);
    const at = (x: number, y: number) => Array.from(rgba.slice((y * 32 + x) * 4, (y * 32 + x) * 4 + 4));
    // The file's left half is red, its right half green; the tile's east runs past the file: transparent.
    expect(at(2, 20)).toEqual([200, 30, 30, 255]);
    expect(at(31, 20)[3]).toBe(0);
    // North-up: the file's top-left nodata hole is near the top of the tile, not the bottom.
    expect(at(0, 31)[3]).toBe(255);
  });

  it("gives a see-through pixel beside the picture its neighbour's colour, so the globe's texture filtering fades the edge instead of darkening it", () => {
    const sw = { lat: 41.9, lon: 12.6 };
    const c = toUtm(sw.lat, sw.lon, ZONE);
    const { raster } = picture();
    const shifted = levelGrids(affineFrom([10, 0, c.e, 0, -10, c.n + 640])!, [[64, 64, 32]]);
    const rect: GeoRect = { west: sw.lon, south: sw.lat, east: sw.lon + 0.012, north: sw.lat + 0.005 };
    const rgba = renderTile("true", { visual: { ...raster, grid: controlGrid(rect, ZONE, shifted[0]) } }, 32);
    const px = (x: number, y: number) => Array.from(rgba.slice((y * 32 + x) * 4, (y * 32 + x) * 4 + 4));
    let edges = 0;
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        if (px(x, y)[3] !== 0) continue;
        const shown = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].filter(([i, j]) => i >= 0 && j >= 0 && i < 32 && j < 32 && px(i, j)[3] > 0);
        if (shown.length === 0) continue;
        edges += 1;
        expect(shown.some(([i, j]) => px(i, j).slice(0, 3).join() === px(x, y).slice(0, 3).join()), `${x},${y}`).toBe(true);
      }
    }
    expect(edges).toBeGreaterThan(0);
  });
});

describe("the see-through pixels around a picture", () => {
  it("each takes the colour of the nearest drawn pixel, however far, and stays see-through, so zoomed-out mipmaps do not darken the edge", () => {
    const px = 8;
    const out = new Uint8ClampedArray(px * px * 4);
    out.set([200, 30, 30, 255], (3 * px + 1) * 4); // red at (1, 3)
    out.set([30, 200, 30, 255], (3 * px + 6) * 4); // green at (6, 3)
    padEdges(out, px);
    const at = (x: number, y: number) => Array.from(out.slice((y * px + x) * 4, (y * px + x) * 4 + 4));
    expect(at(0, 0)).toEqual([200, 30, 30, 0]); // four steps from red, seven from green
    expect(at(7, 7)).toEqual([30, 200, 30, 0]);
    expect(at(1, 3)).toEqual([200, 30, 30, 255]);
    for (let i = 0; i < px * px; i++) if (i !== 3 * px + 1 && i !== 3 * px + 6) expect(out[i * 4 + 3]).toBe(0);
  });

  it("leaves a tile with nothing drawn as it is", () => {
    const out = new Uint8ClampedArray(4 * 4 * 4);
    expect(Array.from(padEdges(out, 4))).toEqual(Array(64).fill(0));
  });
});

const TILE_PX = 32;
/** A control grid that puts output pixel (px, py) on source pixel ((px + 0.5) / k − 0.5, …): k output pixels per
 * source pixel, top-left corners together. */
function gridFor(k: number): Float64Array {
  const g = new Float64Array(9 * 9 * 2), step = TILE_PX / 8;
  for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) { g[(j * 9 + i) * 2] = (i * step) / k - 0.5; g[(j * 9 + i) * 2 + 1] = (j * step) / k - 0.5; }
  return g;
}

/** One single-band raster in one tile, every pixel ``value(col, row)``. */
function band(side: number, value: (col: number, row: number) => number, opts: { u8?: boolean; k?: number } = {}): Raster {
  const b = opts.u8 ? new Uint8Array(side * side) : new Uint16Array(side * side);
  for (let r = 0; r < side; r++) for (let c = 0; c < side; c++) b[r * side + c] = value(c, r);
  return { width: side, height: side, tileWidth: side, tileHeight: side, samples: 1, nodata: 0,
    scale: opts.u8 ? 1 : 0.0001, offset: opts.u8 ? 0 : -0.1, blocks: new Map([["0,0", b]]), grid: gridFor(opts.k ?? 1) };
}

const pixel = (rgba: Uint8ClampedArray, x: number, y: number) => Array.from(rgba.slice((y * TILE_PX + x) * 4, (y * TILE_PX + x) * 4 + 4));
const near = (got: number[], want: readonly number[], tol = 3) => got.every((v, i) => Math.abs(v - want[i]) <= tol);

describe("the true-colour view", () => {
  it("leaves see-through a pixel with any band at 0, since the picture keeps 0 for no data band by band", () => {
    const side = 32, b = new Uint8Array(side * side * 3);
    for (let i = 0; i < side * side; i++) b.set([120, 110, 100], i * 3);
    b.set([0, 110, 100], (5 * side + 5) * 3); // source pixel (5, 5) has no red
    const visual = { width: side, height: side, tileWidth: side, tileHeight: side, samples: 3, nodata: 0, scale: 1, offset: 0,
      blocks: new Map([["0,0", b]]), grid: gridFor(1) };
    const rgba = renderTile("true", { visual }, TILE_PX);
    expect(pixel(rgba, 5, 5)[3]).toBe(0);
    expect(pixel(rgba, 6, 5)).toEqual([120, 110, 100, 255]);
  });
});

describe("the vegetation view", () => {
  // Red 0.05 and near-infrared 0.45 by reflectance: NDVI 0.8. The 20 m mask is vegetation on the left, cloud on the
  // right, and no data in its bottom row.
  const red = band(32, () => 1500), nir = band(32, () => 5500);
  const scl = band(16, (c, r) => (r === 15 ? 0 : c < 8 ? 4 : 9), { u8: true, k: 2 });

  it("colours NDVI from the key's own ramp", () => {
    const rgba = renderTile("vegetation", { red, nir, scl }, TILE_PX);
    expect(near(pixel(rgba, 4, 4), [...rampColour(NDVI_RAMP.stops, 0.8), 255])).toBe(true);
  });

  it("hatches where the mask sees cloud, and leaves the mask's no-data transparent", () => {
    const rgba = renderTile("vegetation", { red, nir, scl }, TILE_PX);
    for (const [x, y] of [[20, 0], [21, 0], [22, 0], [27, 3]]) {
      expect(pixel(rgba, x, y)).toEqual(hatchAt(x, y) ? [...HATCH_STRIPE] : [...HATCH_GAP]);
    }
    expect(pixel(rgba, 4, 31)[3]).toBe(0);
  });

  it("leaves a pixel transparent where a band has no data", () => {
    const holed = band(32, (c, r) => (c < 2 && r < 2 ? 0 : 1500));
    const rgba = renderTile("vegetation", { red: holed, nir, scl }, TILE_PX);
    expect(pixel(rgba, 0, 0)[3]).toBe(0);
    expect(pixel(rgba, 4, 4)[3]).toBe(255);
  });
});

describe("the infrared view", () => {
  it("draws shortwave infrared, narrow near-infrared and red as red, green and blue, stretched", () => {
    const swir22 = band(16, () => 4000, { k: 2 }), nir08 = band(16, () => 2000, { k: 2 }), red = band(16, () => 1500, { k: 2 });
    const rgba = renderTile("infrared", { swir22, nir08, red }, TILE_PX);
    expect(pixel(rgba, 9, 9)).toEqual([stretch(0.3), stretch(0.1), stretch(0.05), 255]);
  });

  it("refuses to draw a view from files it was not given", () => {
    expect(() => renderTile("infrared", { red: band(16, () => 1) }, TILE_PX)).toThrow(/infrared/);
  });
});

describe("the burn severity view, from the pictures before and after", () => {
  // Vegetation before (B8A 0.35, B12 0.08) everywhere; after, a fresh burn (0.10, 0.30) in the top-left quarter.
  // The mask before sees cloud in the top-right corner; after, water in the bottom-left corner.
  const k = { k: 2 };
  const before = { nir08: band(16, () => 4500, k), swir22: band(16, () => 1800, k), scl: band(16, (c, r) => (c >= 8 && r < 4 ? 9 : 4), { u8: true, k: 2 }) };
  const burnt = (c: number, r: number) => c < 8 && r < 8;
  const after = {
    nir08: band(16, (c, r) => (burnt(c, r) ? 2000 : 4500), k), swir22: band(16, (c, r) => (burnt(c, r) ? 4000 : 1800), k),
    scl: band(16, (c, r) => (c < 4 && r >= 12 ? 6 : 4), { u8: true, k: 2 }),
  };
  const colour = (label: string) => { const c = SEVERITY.find((s) => s.label === label)!; return [...c.rgb, c.alpha]; };

  it("paints the drop in burn ratio in its class's colour, and unburned ground see-through", () => {
    const rgba = renderTile("severity", after, TILE_PX, before);
    expect(pixel(rgba, 4, 4)).toEqual(colour("High"));
    expect(pixel(rgba, 12, 20)).toEqual(colour("Unburned"));
  });

  it("hatches where either picture's mask sees cloud, and leaves water undrawn", () => {
    const rgba = renderTile("severity", after, TILE_PX, before);
    expect(pixel(rgba, 20, 2)).toEqual(hatchAt(20, 2) ? [...HATCH_STRIPE] : [...HATCH_GAP]);
    expect(pixel(rgba, 2, 28)[3]).toBe(0);
  });

  it("refuses to draw severity without the picture from before", () => {
    expect(() => renderTile("severity", after, TILE_PX)).toThrow(/severity/);
  });
});
