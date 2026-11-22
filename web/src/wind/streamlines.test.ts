// Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/layers/wind/streamlines.test.mjs, rewritten for
// vitest.
import { describe, expect, it } from "vitest";
import type { WindField } from "./model";
import { bakeWindStreamlines, groupWindPaths, WIND_CELL_DEGREES, WIND_PATH_LIMIT, WIND_PATH_STEPS, type WindPath } from "./streamlines";

function field(u = 12, v = 0): WindField {
  return { nx: 4, ny: 3, lo1: -180, la1: 90, dx: 90, dy: 90, u: new Float32Array(12).fill(u), v: new Float32Array(12).fill(v) };
}

describe("baking streamlines", () => {
  it("is deterministic, equal-area and strictly bounded", () => {
    const first = bakeWindStreamlines(field(), { count: 24 });
    expect(bakeWindStreamlines(field(), { count: 24 })).toEqual(first);
    expect(first).toHaveLength(24);
    for (const path of first) {
      expect(path.coordinates.length).toBeLessThanOrEqual(WIND_PATH_STEPS * 2 + 1);
      expect(path.coordinates.length).toBeGreaterThanOrEqual(3);
      for (let i = 1; i < path.coordinates.length; i++) {
        expect(path.coordinates[i][0]).toBeGreaterThan(path.coordinates[i - 1][0]);
        expect(Math.abs(path.coordinates[i][0] - path.coordinates[i - 1][0])).toBeLessThan(1);
        expect(Math.abs(path.coordinates[i][1] - path.coordinates[i - 1][1])).toBeLessThan(1e-9);
      }
    }
    const oversized = bakeWindStreamlines(field(), { count: 10000, steps: 10000 });
    expect(oversized.length).toBeLessThanOrEqual(WIND_PATH_LIMIT);
    expect(oversized.every((path) => path.coordinates.length <= 33)).toBe(true);
  });

  it("stops at poles, seams, missing and calm data without invalid geometry", () => {
    expect(bakeWindStreamlines(field(0, 0))).toEqual([]);
    expect(bakeWindStreamlines(field(Number.NaN, 1))).toEqual([]);
    expect(bakeWindStreamlines(null)).toEqual([]);
    for (const path of bakeWindStreamlines(field(150, 80), { count: 90 })) {
      path.coordinates.forEach(([lon, lat], i) => {
        expect(Number.isFinite(lon + lat)).toBe(true);
        expect(Math.abs(lat)).toBeLessThanOrEqual(88.5);
        expect(lon >= -180 && lon < 180).toBe(true);
        if (i) expect(Math.abs(lon - path.coordinates[i - 1][0])).toBeLessThan(180);
      });
    }
  });

  it("bends paths where the northward component changes (midpoint integration)", () => {
    const snapshot = { ...field(20, 0), v: new Float32Array([-20, -10, 0, 10, -20, -10, 0, 10, -20, -10, 0, 10]) };
    const path = bakeWindStreamlines(snapshot, { count: 1 })[0];
    expect(path.coordinates).toHaveLength(33);
    const middle = path.coordinates[16];
    expect(middle[0]).toBe(0);
    expect(path.coordinates[0][1]).toBeGreaterThan(middle[1]);
    expect(path.coordinates.at(-1)![1]).toBeGreaterThan(middle[1]);
  });
});

describe("grouping baked paths by region", () => {
  it("keeps every path and their order within each cell, and leaves the bake untouched", () => {
    const paths = bakeWindStreamlines(field());
    const before = structuredClone(paths);
    const groups = groupWindPaths(paths);
    expect(WIND_CELL_DEGREES).toBe(30);
    expect(groups).toHaveLength(72);
    expect(paths).toEqual(before);
    const grouped = groups.flatMap((cell) => cell.paths);
    expect(grouped).toHaveLength(paths.length);
    expect(new Set(grouped).size).toBe(paths.length);
    for (const cell of groups) expect(cell.paths).toEqual(paths.filter((path) => cell.paths.includes(path)));
    expect(groupWindPaths(paths)).toEqual(groups);
    expect(groupWindPaths([])).toEqual([]);
  });

  it("uses the middle coordinate, wraps longitude and clamps the polar cells", () => {
    const path = (lon: number, lat: number): WindPath => ({ coordinates: [[-15, -15], [lon, lat], [150, 80]], speed: 1, seed: 0, phase: 0 });
    const a = path(-180, -90), b = path(180, -90), c = path(540, -90);
    const north = path(179.9, 90), boundary = path(-150, -60);
    expect(groupWindPaths([a, north, boundary, b, c])).toEqual([
      { id: 0, paths: [a, b, c] },
      { id: 71, paths: [north] },
      { id: 13, paths: [boundary] },
    ]);
    expect(groupWindPaths([a, north], 90)).toHaveLength(2);
    for (const size of [0, -30, Number.NaN, Infinity, 181]) expect(() => groupWindPaths([], size)).toThrow(RangeError);
  });
});
