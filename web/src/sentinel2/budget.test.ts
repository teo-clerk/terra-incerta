import { describe, expect, it } from "vitest";
import { budgetFor, MIN_PLACE_BYTES, VisitAllowance, VISIT_PLACES } from "./budget";
import { levelRange } from "./tiles";
import { regionAround } from "./stac";

describe("what one picture may cost", () => {
  it("gives a desktop 40 MB, a phone 15 MB and Save-Data 8 MB", () => {
    const MB = 1024 * 1024;
    expect(budgetFor({ saveData: false, coarsePointer: false, deviceMemoryGb: 8 })).toEqual({ bytes: 40 * MB, decoded: 96 * MB });
    expect(budgetFor({ saveData: false, coarsePointer: true, deviceMemoryGb: 4 })).toEqual({ bytes: 15 * MB, decoded: 32 * MB });
    expect(budgetFor({ saveData: true, coarsePointer: true, deviceMemoryGb: null }).bytes).toBe(8 * MB);
  });
});

describe("what one visit may read across its places", () => {
  const MB = 1024 * 1024;
  it("gives each place its own budget until the visit has read four places' worth, then the rest, then nothing", () => {
    const visit = new VisitAllowance();
    expect(visit.next(40 * MB)).toBe(40 * MB);
    visit.spend(150 * MB);
    expect(visit.next(40 * MB)).toBe(VISIT_PLACES * 40 * MB - 150 * MB);
    visit.spend(9 * MB);
    expect(visit.next(40 * MB)).toBe(0); // 1 MB left is less than a search and its masks take
    expect(visit.read).toBe(159 * MB);
    expect(MIN_PLACE_BYTES).toBeGreaterThan(1 * MB);
  });
});

describe("the Cesium levels a region is drawn at", () => {
  it("starts where a handful of tiles cover the region and stops just finer than 10 m", () => {
    const r = regionAround(41.898, 12.481);
    const { min, max } = levelRange(r, 10);
    const span = 180 / 2 ** min;
    expect(span).toBeGreaterThanOrEqual(2 * (r.east - r.west)); // at most 2 × 2 tiles at the first level
    const groundAtMax = ((180 / 2 ** max) * 82_900) / 256;
    expect(groundAtMax).toBeLessThanOrEqual(10);
    expect(groundAtMax).toBeGreaterThan(5);
  });
});
