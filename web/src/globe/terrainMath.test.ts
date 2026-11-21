import { describe, expect, it } from "vitest";
import {
  bilinear,
  clampToTiles,
  MAX_MERCATOR_LAT,
  mercatorPixel,
  pointHeight,
  sampleHeights,
  terrariumHeight,
  tilesFor,
  zoomFor,
  type Rect,
} from "./terrainMath";

describe("decoding a Terrarium pixel", () => {
  it("is R·256 + G + B/256 − 32768 metres", () => {
    expect(terrariumHeight(128, 0, 0)).toBe(0);
    expect(terrariumHeight(130, 120, 128)).toBeCloseTo(632.5, 6); // 2·256 + 120 + 0.5
    expect(terrariumHeight(127, 0, 0)).toBe(-256);
  });
});

describe("Web Mercator pixels", () => {
  it("puts lon −180 at the left edge and the equator in the middle", () => {
    expect(mercatorPixel(0, -180, 0)).toEqual({ px: 0, py: 128 });
    const p = mercatorPixel(0, 0, 1);
    expect(p.px).toBeCloseTo(256, 9);
    expect(p.py).toBeCloseTo(256, 9);
  });
  it("clamps latitude to the projection's limit instead of running to infinity", () => {
    expect(mercatorPixel(90, 0, 0).py).toBeCloseTo(mercatorPixel(MAX_MERCATOR_LAT, 0, 0).py, 9);
    expect(mercatorPixel(MAX_MERCATOR_LAT, 0, 0).py).toBeCloseTo(0, 3);
    expect(mercatorPixel(-90, 0, 0).py).toBeCloseTo(256, 3);
  });
});

describe("choosing the Terrarium zoom for a geographic tile", () => {
  it("is one level finer than the tile at the equator", () => {
    expect(zoomFor(5, 0)).toBe(6);
  });
  it("is coarser towards the poles, where Mercator stretches, so a tile needs few images", () => {
    expect(zoomFor(5, 80)).toBeLessThan(6);
    expect(zoomFor(0, 80)).toBe(0);
  });
  it("never asks for more than zoom 13", () => {
    expect(zoomFor(20, 0)).toBe(13);
  });
});

const tile = (rect: Rect) => rect;

describe("which images a tile needs", () => {
  it("is the block of Mercator tiles under the grid, an edge on a boundary belonging to the tile before it", () => {
    // lon 0–90 at zoom 2 is exactly column 2; lat 0–45 spans rows 1 (45° N…) to 1 (…0°, the boundary).
    const keys = tilesFor(tile({ west: 0, south: 0, east: 90, north: 45 }), 65, 2);
    expect(keys.map((k) => `${k.z}/${k.x}/${k.y}`)).toEqual(["2/2/1"]);
  });
  it("covers the whole world at zoom 1 with its four tiles", () => {
    const keys = tilesFor(tile({ west: -180, south: -85, east: 180, north: 85 }), 65, 1);
    expect(keys.map((k) => `${k.x}/${k.y}`).sort()).toEqual(["0/0", "0/1", "1/0", "1/1"]);
  });
  it("clamps reads into the loaded block", () => {
    const clamp = clampToTiles([{ z: 2, x: 2, y: 1 }]);
    expect(clamp(768, 512)).toEqual([767, 511]);
    expect(clamp(600, 300)).toEqual([600, 300]);
  });
});

describe("bilinear sampling on the global pixel grid", () => {
  const ramp = (x: number, y: number) => 3 * x + 2 * y;
  it("reproduces a linear field exactly", () => {
    expect(bilinear(10.25, 20.75, ramp, 512)).toBeCloseTo(ramp(10.25, 20.75), 9);
  });
  it("reads only the pixel itself on an exact pixel corner (no neighbour needed)", () => {
    const read = (x: number, y: number) => { if (x !== 7 || y !== 9) throw new Error("read a neighbour"); return 42; };
    expect(bilinear(7, 9, read, 512)).toBe(42);
  });
  it("clamps at the world's edge instead of reading outside it", () => {
    expect(bilinear(0, 0, ramp, 512)).toBe(ramp(0, 0));
    expect(bilinear(512, 512, ramp, 512)).toBe(ramp(511, 511));
  });
});

describe("a heightmap for a tile", () => {
  it("is size × size, north row first, and never below sea level", () => {
    const rect = { west: 10, south: 40, east: 11, north: 41 };
    const heights = sampleHeights(rect, 5, 8, (_x, y) => 30_000 - y); // y ≈ 24,000 here: north (smaller y) is higher
    expect(heights).toHaveLength(25);
    expect(heights[0]).toBeGreaterThan(heights[20]); // north is higher in this field
    const sea = sampleHeights(rect, 5, 8, () => -4000);
    expect(Math.min(...sea)).toBe(0);
  });
});

describe("a clicked point's height, given the open-ocean artefacts of the fine tiles", () => {
  it("on land takes the fine reading, unless the fine tile puts a shoreline kilometres under the sea", () => {
    expect(pointHeight(4760, 4772)).toBe(4772);
    expect(pointHeight(2, -13143)).toBe(2);
    expect(pointHeight(40, -20)).toBe(-20);
  });
  it("at sea keeps the coarse sea floor: fine ocean tiles hold stripes of 0 and −13 km (checked at 36.5° N 30° W)", () => {
    expect(pointHeight(-3169, -8728)).toBe(-3169);
    expect(pointHeight(-3169, 0)).toBe(-3169);
  });
  it("on a coast or in shallow water takes the fine reading when the two agree, so a beach is not put under the sea", () => {
    expect(pointHeight(-12, 3)).toBe(3);
    expect(pointHeight(-30, -2400)).toBe(-30);
  });
});
