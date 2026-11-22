import { describe, expect, it } from "vitest";
import { advance, blendField, sampleInto } from "./field";
import { advect, blendAt, sampleBlend, sampleWind, type WindField, type WindSteps } from "./model";

const NX = 360, NY = 181;
function field(fn: (lon: number, lat: number) => [number, number]): WindField {
  const u = new Float32Array(NX * NY), v = new Float32Array(NX * NY);
  for (let r = 0; r < NY; r++) for (let c = 0; c < NX; c++) [u[r * NX + c], v[r * NX + c]] = fn(c, 90 - r);
  return { u, v, nx: NX, ny: NY, lo1: 0, la1: 90, dx: 1, dy: 1 };
}
const wavy = field((lon, lat) => [10 * Math.sin((lon * Math.PI) / 45) + lat / 9, 5 * Math.cos((lat * Math.PI) / 30) - lon / 72]);
const calm = field(() => [0, 0]);
const H = 3_600_000;
const STEPS: WindSteps = [{ validMs: 0, field: calm }, { validMs: 3 * H, field: wavy }];
const POINTS = [[12.5, 41.9], [-179.6, 0.4], [179.99, -33.3], [0, 89.7], [-0.3, -89.9], [359.5, 10], [-540.25, 5.5]];

describe("the wind sampled in a frame's loop", () => {
  it.each(POINTS)("matches the ported sampler at %f, %f", (lon, lat) => {
    const out = new Float64Array(2);
    sampleInto(wavy, lon, lat, out);
    const w = sampleWind(wavy, lon, lat);
    expect(out[0]).toBeCloseTo(w.u, 9);
    expect(out[1]).toBeCloseTo(w.v, 9);
  });

  it.each(POINTS.filter(([, lat]) => Math.abs(lat) < 80))("moves a point as the ported advect does at %f, %f", (lon, lat) => {
    const out = new Float64Array(3);
    expect(advance(wavy, lon, lat, 1800, out)).toBe(true);
    const moved = advect({ lon, lat }, sampleWind(wavy, lon, lat), 1800);
    expect(out[0]).toBeCloseTo(moved.lon, 9);
    expect(out[1]).toBeCloseTo(moved.lat, 9);
    const w = sampleWind(wavy, lon, lat);
    expect(out[2]).toBeCloseTo(Math.hypot(w.u, w.v), 9);
  });

  it("lets a point go that the wind carries past 85°", () => {
    const north = field(() => [0, 50]);
    expect(advance(north, 10, 84.9, 3600, new Float64Array(3))).toBe(false);
  });
});

describe("the two steps around the clock, blended into one field", () => {
  it("equals the ported blend at every point, and is each step at its own time", () => {
    const at = 2 * H;
    const blended = blendField(STEPS, at)!;
    const blend = blendAt(STEPS, at)!;
    for (const [lon, lat] of POINTS) {
      const w = sampleBlend(blend, lon, lat), b = sampleWind(blended, lon, lat);
      expect(b.u).toBeCloseTo(w.u, 5);
      expect(b.v).toBeCloseTo(w.v, 5);
    }
    expect(blendField(STEPS, 0)).toBe(calm);
    expect(blendField(STEPS, 3 * H)).toBe(wavy);
  });

  it("is nothing outside the steps", () => {
    expect(blendField(STEPS, -1)).toBeNull();
    expect(blendField(STEPS, 3 * H + 1)).toBeNull();
  });

  it("can write into buffers it is given, leaving the steps alone", () => {
    const scratch = { u: new Float32Array(NX * NY), v: new Float32Array(NX * NY) };
    const blended = blendField(STEPS, 1.5 * H, scratch)!;
    expect(blended.u).toBe(scratch.u);
    expect(blended.u[100]).toBeCloseTo(wavy.u[100] / 2, 5);
    expect(calm.u[100]).toBe(0);
  });
});
