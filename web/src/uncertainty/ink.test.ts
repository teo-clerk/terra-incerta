import { describe, expect, it } from "vitest";
import { MAX_UNMEASURED_AGE_DAYS, uncertaintyInk } from "./ink";

describe("how uncertainty is drawn", () => {
  it("draws a measured error as a band that long, at full strength", () => {
    expect(uncertaintyInk({ kind: "measured", errorKm: 3.2 })).toEqual({ draw: true, alpha: 1, bandKm: 3.2 });
    expect(uncertaintyInk({ kind: "measured", errorKm: 0 })).toEqual({ draw: true, alpha: 1, bandKm: 0 });
  });

  it("fades an unmeasured position as its data ages, with no band, and draws none past 14 days", () => {
    const fresh = uncertaintyInk({ kind: "unmeasured", ageDays: 0.5 });
    expect(fresh).toEqual({ draw: true, alpha: 1, bandKm: null });
    const week = uncertaintyInk({ kind: "unmeasured", ageDays: 7 });
    const fortnight = uncertaintyInk({ kind: "unmeasured", ageDays: MAX_UNMEASURED_AGE_DAYS });
    expect(week.alpha).toBeLessThan(1);
    expect(fortnight.alpha).toBeLessThan(week.alpha);
    expect(fortnight.alpha).toBeGreaterThanOrEqual(0.35);
    expect(uncertaintyInk({ kind: "unmeasured", ageDays: MAX_UNMEASURED_AGE_DAYS + 0.01 })).toEqual({ draw: false, alpha: 0, bandKm: null });
  });

  it("counts age either side of the data's time: a clock moved before the elements' epoch ages them too", () => {
    expect(uncertaintyInk({ kind: "unmeasured", ageDays: -7 })).toEqual(uncertaintyInk({ kind: "unmeasured", ageDays: 7 }));
    expect(uncertaintyInk({ kind: "unmeasured", ageDays: -20 }).draw).toBe(false);
  });

  it("draws nothing for an error or an age that is not a number", () => {
    expect(uncertaintyInk({ kind: "measured", errorKm: Number.NaN }).draw).toBe(false);
    expect(uncertaintyInk({ kind: "unmeasured", ageDays: Number.NaN }).draw).toBe(false);
  });
});
