import { describe, expect, it } from "vitest";
import { MAX_RECKON_MS, RESAMPLE_MS, Resampler } from "./resample";

const T0 = Date.UTC(2026, 10, 22, 12);

/** A resampler over ``n`` objects whose samples succeed unless listed in ``lost``, recording what it asked. */
function make(n: number, lost: number[] = []) {
  const asked: number[] = [];
  const r = new Resampler(n, (i) => { asked.push(i); return !lost.includes(i); });
  return { r, asked };
}

const all = () => true;
const budget = (n: number) => { let left = n; return () => left-- <= 0; };

describe("the catalogue's resampling within a frame's budget", () => {
  it("samples every wanted object once, then not again within the resample interval", () => {
    const { r, asked } = make(4);
    r.run(T0, all, budget(100));
    expect(asked).toEqual([0, 1, 2, 3]);
    r.run(T0 + RESAMPLE_MS, all, budget(100));
    expect(asked).toHaveLength(4);
    r.run(T0 + RESAMPLE_MS + 1, all, budget(100));
    expect(asked).toHaveLength(8);
  });

  it("asks only wanted objects", () => {
    const { r, asked } = make(4);
    r.run(T0, (i) => i % 2 === 0, budget(100));
    expect(asked).toEqual([0, 2]);
  });

  it("stops when the frame's budget is spent and goes on from there next frame, round the ring", () => {
    const { r, asked } = make(5);
    r.run(T0, all, budget(2));
    expect(asked).toEqual([0, 1]);
    r.run(T0, all, budget(2));
    expect(asked).toEqual([0, 1, 2, 3]);
    r.run(T0, all, budget(2));
    expect(asked).toEqual([0, 1, 2, 3, 4]);
  });

  it("places an object only within the reckoning cap of its sample, either side, and never a lost one", () => {
    const { r } = make(3, [2]);
    r.run(T0, all, budget(100));
    expect(r.placeable(0, T0 + MAX_RECKON_MS)).toBe(true);
    expect(r.placeable(0, T0 - MAX_RECKON_MS)).toBe(true);
    expect(r.placeable(0, T0 + MAX_RECKON_MS + 1)).toBe(false);
    expect(r.placeable(1, T0)).toBe(true);
    expect(r.placeable(2, T0)).toBe(false);
  });

  it("counts as behind an object never sampled or past the cap, but not a lost one SGP4 has no state for", () => {
    const { r } = make(3, [2]);
    expect(r.behind(0, T0)).toBe(true);
    r.run(T0, all, budget(100));
    expect(r.behind(0, T0)).toBe(false);
    expect(r.behind(2, T0)).toBe(false);
    expect(r.behind(0, T0 + MAX_RECKON_MS + 1)).toBe(true);
  });

  it("asks a lost object again after the resample interval", () => {
    const { r, asked } = make(1, [0]);
    r.run(T0, all, budget(100));
    r.run(T0 + 1000, all, budget(100));
    expect(asked).toEqual([0]);
    r.run(T0 + RESAMPLE_MS + 1, all, budget(100));
    expect(asked).toEqual([0, 0]);
  });

  it("the interval is within the cap", () => {
    expect(RESAMPLE_MS).toBeLessThan(MAX_RECKON_MS);
  });
});
