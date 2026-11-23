import { describe, expect, it } from "vitest";
import { cellShade, FADE_STEPS, isOpenable, steppedAlpha, TOO_FEW } from "./style";

const cell = (aircraft: number, degraded: number, level: "low" | "medium" | "high") => ({ aircraft, degraded, level });

describe("how a cell is drawn", () => {
  it("in the band's ink, stronger the worse it is", () => {
    const high = cellShade(cell(10, 3, "high"), 1);
    const medium = cellShade(cell(50, 2, "medium"), 1);
    const low = cellShade(cell(10, 0, "low"), 1);
    expect(high.css).not.toBe(medium.css);
    expect(high.alpha).toBeGreaterThan(medium.alpha);
    expect(medium.alpha).toBeGreaterThan(low.alpha);
  });

  it("a low cell with too few aircraft to tell is drawn as heard, not as clean", () => {
    const few = cellShade(cell(TOO_FEW - 1, 0, "low"), 1);
    const low = cellShade(cell(TOO_FEW, 0, "low"), 1);
    expect(few.kind).toBe("few");
    expect(low.kind).toBe("low");
    expect(few.alpha).toBeLessThan(low.alpha);
  });

  it("fades with the scan's age, never brighter than its band", () => {
    expect(cellShade(cell(10, 3, "high"), 0.5).alpha).toBeCloseTo(cellShade(cell(10, 3, "high"), 1).alpha / 2);
  });

  it("opens a card only where aircraft reported trouble: elsewhere a click is the place's", () => {
    expect(isOpenable(cell(10, 3, "high"))).toBe(true);
    expect(isOpenable(cell(50, 2, "medium"))).toBe(true);
    expect(isOpenable(cell(10, 1, "low"))).toBe(false);
  });
});

describe("the fade, in steps", () => {
  it("so the cells' colours change a few times over hours, not every frame", () => {
    expect(steppedAlpha(1)).toBe(1);
    expect(steppedAlpha(0.999)).toBe(1);
    expect(steppedAlpha(0)).toBe(0);
    const seen = new Set(Array.from({ length: 1001 }, (_, i) => steppedAlpha(i / 1000)));
    expect(seen.size).toBe(FADE_STEPS + 1);
  });
});
