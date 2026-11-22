// Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/layers/wind/model.test.mjs, rewritten for vitest;
// the blend between forecast steps and the words are new.
import { describe, expect, it } from "vitest";
import { advect, blendAt, sampleBlend, sampleWind, windSpeed, windWords, type WindField, type WindSteps } from "./model";

const field: WindField = { u: Float32Array.from([1, 2, 3, 4]), v: Float32Array.from([5, 6, 7, 8]), nx: 2, ny: 2, lo1: 0, la1: 90, dx: 180, dy: 90 };
const uniform = (u: number, v: number): WindField => ({ u: new Float32Array(4).fill(u), v: new Float32Array(4).fill(v), nx: 2, ny: 2, lo1: 0, la1: 90, dx: 180, dy: 90 });

describe("sampling a wind grid", () => {
  it("interpolates, wraps, clamps, and gives calm for a point it cannot read", () => {
    expect(sampleWind(field, 0, 90)).toEqual({ u: 1, v: 5 });
    expect(sampleWind(field, 90, 45)).toEqual({ u: 2.5, v: 6.5 });
    expect(sampleWind(field, 359.99, 90)).toEqual(sampleWind(field, -0.01, 90));
    expect(sampleWind(field, 0, 100)).toEqual({ u: 1, v: 5 });
    expect(sampleWind(field, Infinity, 0)).toEqual({ u: 0, v: 0 });
  });
  it("gives the speed as the vector's length", () => {
    expect(windSpeed(3, 4)).toBe(5);
  });
});

describe("moving a point with the wind", () => {
  it("wraps across the date line and stops short of the poles, leaving the point it was given as it was", () => {
    const start = { lon: 179, lat: 88 };
    const moved = advect(start, { u: 10, v: 100 }, 3600);
    expect(moved.lon).toBeLessThan(0);
    expect(moved.lat).toBe(89);
    expect(start).toEqual({ lon: 179, lat: 88 });
  });
});

describe("the wind at the clock's time, between two forecast steps", () => {
  const T0 = Date.parse("2026-11-22T06:00:00Z");
  const H = 3_600_000;
  const steps: WindSteps = [{ validMs: T0, field: uniform(0, 0) }, { validMs: T0 + 3 * H, field: uniform(3, -6) }];

  it("blends the two steps around it in proportion to the time between them", () => {
    const blend = blendAt(steps, T0 + H)!;
    expect(blend.t).toBeCloseTo(1 / 3, 12);
    const w = sampleBlend(blend, 10, 10);
    expect(w.u).toBeCloseTo(1, 6);
    expect(w.v).toBeCloseTo(-2, 6);
  });
  it("is the step itself at a step's valid time, the last one included", () => {
    expect(blendAt(steps, T0)!.t).toBe(0);
    expect(sampleBlend(blendAt(steps, T0 + 3 * H)!, 0, 0)).toEqual({ u: 3, v: -6 });
  });
  it("is nothing before the first step or after the last", () => {
    expect(blendAt(steps, T0 - 1)).toBeNull();
    expect(blendAt(steps, T0 + 3 * H + 1)).toBeNull();
    expect(blendAt([], T0)).toBeNull();
  });
});

describe("the wind in words", () => {
  it("gives the speed in km/h and knots and where the wind blows from", () => {
    expect(windWords(0, -10)).toBe("36 km/h (19 kn) from the north");
    expect(windWords(-5, -5)).toBe("25 km/h (14 kn) from the north-east");
    expect(windWords(10, 0)).toBe("36 km/h (19 kn) from the west");
  });
  it("says calm below 1 km/h", () => {
    expect(windWords(0.1, 0.1)).toBe("calm");
  });
});
