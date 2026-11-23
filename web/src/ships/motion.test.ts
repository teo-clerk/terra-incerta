import { describe, expect, it } from "vitest";
import { fixAtOrBefore, greatCircleAt, shipPositionAt, type Fix } from "./motion";

// Follows GEV 0.3.0's src/layers/vessels/motion.test.mjs, with its one change pinned: before its first fix a ship is
// nowhere (GEV holds it at that fix).

const fixes: Fix[] = [
  { atMs: 1_000, lat: 0, lon: 0 },
  { atMs: 2_000, lat: 1, lon: 0 },
  { atMs: 4_000, lat: 1, lon: 2 },
];

describe("shipPositionAt", () => {
  it("places a ship on its fixes and moves it between them along the great circle", () => {
    expect(shipPositionAt(fixes, 1_000)).toEqual({ lat: 0, lon: 0 });
    const back = shipPositionAt(fixes, 1_500)!;
    expect(back.lat).toBeCloseTo(0.5, 3);
    expect(Math.abs(back.lon)).toBeLessThan(1e-6);
    const on = shipPositionAt(fixes, 3_000)!;
    expect(on.lat).toBeCloseTo(1, 3);
    expect(on.lon).toBeCloseTo(1, 3);
  });

  it("holds a ship at its newest fix after it: it is never projected past", () => {
    expect(shipPositionAt(fixes, 4_000)).toEqual({ lat: 1, lon: 2 });
    expect(shipPositionAt(fixes, 9_000)).toEqual({ lat: 1, lon: 2 });
  });

  it("puts a ship nowhere before its first fix (GEV held it there)", () => {
    expect(shipPositionAt(fixes, 999)).toBeNull();
    expect(shipPositionAt([], 1_000)).toBeNull();
  });

  it("holds a ship of one fix from that fix on", () => {
    const one = [{ atMs: 5_000, lat: 60, lon: 25 }];
    expect(shipPositionAt(one, 4_999)).toBeNull();
    expect(shipPositionAt(one, 5_000)).toEqual({ lat: 60, lon: 25 });
    expect(shipPositionAt(one, 50_000)).toEqual({ lat: 60, lon: 25 });
  });

  it("is nowhere at a time that is not a number", () => {
    expect(shipPositionAt(fixes, Number.NaN)).toBeNull();
  });
});

describe("fixAtOrBefore", () => {
  it("finds the newest fix at or before a time", () => {
    expect(fixAtOrBefore(fixes, 999)).toBeNull();
    expect(fixAtOrBefore(fixes, 1_000)).toBe(fixes[0]);
    expect(fixAtOrBefore(fixes, 1_999)).toBe(fixes[0]);
    expect(fixAtOrBefore(fixes, 2_000)).toBe(fixes[1]);
    expect(fixAtOrBefore(fixes, 3_999)).toBe(fixes[1]);
    expect(fixAtOrBefore(fixes, 1e12)).toBe(fixes[2]);
    expect(fixAtOrBefore([], 1_000)).toBeNull();
  });
});

describe("greatCircleAt", () => {
  it("goes a fraction of the way along the shorter arc", () => {
    const mid = greatCircleAt(0, 0, 0, 2, 0.5);
    expect(mid.lat).toBeCloseTo(0, 9);
    expect(mid.lon).toBeCloseTo(1, 9);
    expect(greatCircleAt(10, 20, 10, 20, 0.3)).toEqual({ lat: 10, lon: 20 });
  });

  it("crosses the antimeridian the short way", () => {
    const mid = greatCircleAt(0, 179.5, 0, -179.5, 0.5);
    expect(Math.abs(mid.lon)).toBeCloseTo(180, 6);
  });
});
