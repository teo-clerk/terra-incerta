import { describe, expect, it } from "vitest";
import { affineFrom, blocksFor, chooseLevel, controlGrid, levelGrids, sampleGrid, sourceWindow, tileGroundResolution, type GeoRect, GridRows, sampleGridInto } from "./grid";
import { toUtm, utmFromEpsg } from "./utm";

const ZONE = utmFromEpsg(32633)!;
// Earth Search's T33TTG, B04: 10 m, 10980 px, with GDAL's overviews.
const AFFINE = affineFrom([10, 0, 199980, 0, -10, 4700040])!;
const B04 = levelGrids(AFFINE, [[10980, 10980, 1024], [5490, 5490, 512], [2745, 2745, 512], [1373, 1373, 512], [687, 687, 512]]);
const B12 = levelGrids(affineFrom([20, 0, 199980, 0, -20, 4700040])!, [[5490, 5490, 512], [2745, 2745, 256], [1373, 1373, 256], [687, 687, 256], [344, 344, 256]]);

/** A Cesium geographic tile (level ≥ 1) around Rome, 256 px. */
function tileAround(level: number): GeoRect {
  const span = 180 / 2 ** level;
  const west = Math.floor(12.4 / span) * span, south = Math.floor(41.8 / span) * span;
  return { west, south, east: west + span, north: south + span };
}

describe("the source grid of a Sentinel-2 asset", () => {
  it("reads a north-up affine and refuses a rotated or flipped one", () => {
    expect(AFFINE).toEqual({ x0: 199980, y0: 4700040, res: 10 });
    expect(affineFrom([10, 1, 0, 0, -10, 0])).toBeNull();
    expect(affineFrom([10, 0, 0, 0, 10, 0])).toBeNull();
    expect(affineFrom([10, 0, 0])).toBeNull();
  });

  it("gives each overview its own pixel size, as GDAL does (the extent over the overview's width)", () => {
    expect(B04.map((g) => Math.round(g.resX * 100) / 100)).toEqual([10, 20, 40, 79.97, 159.83]);
  });
});

describe("choosing the overview for a Cesium tile", () => {
  it("measures a tile's ground resolution east to west at its middle latitude", () => {
    const r = tileGroundResolution({ west: 12, south: 41, east: 12.1, north: 41.1 }, 256);
    expect(r).toBeGreaterThan(32.5);
    expect(r).toBeLessThan(33);
  });

  it("takes the coarsest overview no coarser than 1.5 times the tile's ground resolution", () => {
    expect(chooseLevel(30, B04)).toBe(2); // 40 m ≤ 45 m
    expect(chooseLevel(12, B04)).toBe(0); // 20 m > 18 m: full resolution
    expect(chooseLevel(5, B04)).toBe(0); // finer than the data: full resolution, Cesium magnifies
    expect(chooseLevel(10_000, B04)).toBe(4);
    expect(chooseLevel(10, B12)).toBe(0); // a 20 m band never pretends to be 10 m
  });
});

describe("mapping a tile's pixels onto the source", () => {
  it.each([8, 10, 12, 14])("stays within 0.05 source pixels of exact projection at Cesium level %i", (lvl) => {
    const rect = tileAround(lvl);
    const level = chooseLevel(tileGroundResolution(rect, 256), B04);
    const g = B04[level];
    const grid = controlGrid(rect, ZONE, g);
    let worst = 0;
    for (let py = 0; py < 256; py += 7) {
      for (let px = 0; px < 256; px += 7) {
        const lon = rect.west + ((px + 0.5) / 256) * (rect.east - rect.west);
        const lat = rect.north - ((py + 0.5) / 256) * (rect.north - rect.south);
        const { e, n } = toUtm(lat, lon, ZONE);
        const col = (e - g.x0) / g.resX - 0.5, row = (g.y0 - n) / g.resY - 0.5;
        const [c, r] = sampleGrid(grid, 256, px, py);
        worst = Math.max(worst, Math.hypot(c - col, r - row));
      }
    }
    expect(worst).toBeLessThan(0.05);
  });

  it("finds the window and the tiles to read, clamped to the image", () => {
    const rect = tileAround(12);
    const g = B04[0];
    const win = sourceWindow(controlGrid(rect, ZONE, g), g);
    expect(win.col1).toBeGreaterThan(win.col0);
    expect(win.row1).toBeGreaterThan(win.row0);
    const tiles = blocksFor(win, g);
    expect(tiles.length).toBeGreaterThan(0);
    for (const t of tiles) {
      expect(t.tx).toBeGreaterThanOrEqual(0);
      expect(t.tx).toBeLessThan(Math.ceil(g.width / g.tileWidth));
    }
  });

  it("finds nothing to read for a tile off the image", () => {
    const rect = { west: 30, south: 41, east: 30.05, north: 41.05 };
    const g = B04[0];
    expect(blocksFor(sourceWindow(controlGrid(rect, ZONE, g), g), g)).toEqual([]);
  });
});

describe("source positions row by row", () => {
  it("gives every pixel of every grid the position the per-pixel interpolation gives", () => {
    const grids = [0, 1].map((g) => Float64Array.from({ length: 9 * 9 * 2 }, (_, k) => 1000 * g + k * 3.7 + Math.sin(k * (g + 1)) * 50));
    const rows = new GridRows(grids, 256);
    const pos = new Float64Array(4), want = new Float64Array(2);
    for (const py of [0, 31, 32, 100, 255]) {
      rows.row(py);
      for (const px of [0, 1, 31, 32, 63, 128, 254, 255]) {
        rows.at(px, pos);
        for (const g of [0, 1]) {
          sampleGridInto(grids[g], 256, px, py, want);
          expect(pos[2 * g]).toBeCloseTo(want[0], 9);
          expect(pos[2 * g + 1]).toBeCloseTo(want[1], 9);
        }
      }
    }
  });
});
