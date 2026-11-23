import { describe, expect, it } from "vitest";
import { MAX_UNMEASURED_AGE_DAYS, movingInk, uncertaintyInk } from "./ink";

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

describe("how a moving thing's last report is drawn (phase 7)", () => {
  const HOUR = 3_600_000;

  it("draws a fresh report at full strength, its reach the distance it could have gone since", () => {
    // 10 knots for 6 minutes: a nautical mile, 1.852 km.
    const ink = movingInk({ ageMs: 6 * 60_000, speedMps: 10 * 1852 / 3600, limitMs: HOUR });
    expect(ink.draw).toBe(true);
    expect(ink.alpha).toBe(1);
    expect(ink.reachKm).toBeCloseTo(1.852, 6);
  });

  it("fades a report as it ages, to the shared faded strength at its limit, and draws none past it", () => {
    const half = movingInk({ ageMs: HOUR / 2, speedMps: null, limitMs: HOUR });
    const end = movingInk({ ageMs: HOUR, speedMps: null, limitMs: HOUR });
    expect(half.alpha).toBeLessThan(1);
    expect(end.alpha).toBeLessThan(half.alpha);
    expect(end.alpha).toBeCloseTo(0.35, 9);
    expect(movingInk({ ageMs: HOUR + 1, speedMps: 5, limitMs: HOUR })).toEqual({ draw: false, alpha: 0, reachKm: null });
  });

  it("gives no reach when the speed is not known, and draws none for a report from the future or of no age", () => {
    expect(movingInk({ ageMs: 60_000, speedMps: null, limitMs: HOUR }).reachKm).toBeNull();
    expect(movingInk({ ageMs: -1, speedMps: 5, limitMs: HOUR }).draw).toBe(false);
    expect(movingInk({ ageMs: Number.NaN, speedMps: 5, limitMs: HOUR }).draw).toBe(false);
  });
});
