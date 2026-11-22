import { describe, expect, it } from "vitest";
import { emptyAt, emptySentence } from "../feeds/spans";
import { cycloneSpan, fireSpan, launchSpan, perimeterSpan } from "./familySpans";

const H = 3_600_000;
const D = 24 * H;
const T = Date.UTC(2026, 10, 22, 9, 36);

describe("the span of time each family has data for", () => {
  it("launches: from 14 days before the first to a day after the last", () => {
    const s = launchSpan([{ netMs: T }, { netMs: T + 10 * D }])!;
    expect([s.fromMs, s.toMs]).toEqual([T - 14 * D, T + 11 * D]);
    expect(s.label).toBe("launches");
    expect(launchSpan([])).toBeNull();
  });

  it("perimeters: two days either side of the file's time", () => {
    const s = perimeterSpan(T);
    expect([s.fromMs, s.toMs]).toEqual([T - 2 * D, T + 2 * D]);
    expect(s.covers).toBe("the perimeters of 22 Nov 2026");
  });

  it("fire detections: from the first detection to a day after the last", () => {
    const s = fireSpan([{ firstMs: T - 20 * H, lastMs: T - H }, { firstMs: T - 5 * H, lastMs: T }], T)!;
    expect([s.fromMs, s.toMs]).toEqual([T - 20 * H, T + D]);
    expect(s.covers).toBe("the 24 hours to 09:36 UTC on 22 Nov 2026");
  });

  it("cyclone forecasts: from the first track point to the last forecast point", () => {
    const s = cycloneSpan([{ trackMs: [T - 2 * D, T - D], forecastMs: [T + D] }, { trackMs: [T - 3 * D], forecastMs: [] }])!;
    expect([s.fromMs, s.toMs]).toEqual([T - 3 * D, T + D]);
    expect(cycloneSpan([{ trackMs: [], forecastMs: [] }])).toBeNull();
  });

  it("are said in one sentence when the clock is outside them", () => {
    const spans = [fireSpan([{ firstMs: T - 20 * H, lastMs: T }], T)!, perimeterSpan(T)];
    expect(emptySentence(emptyAt(spans, T - 3 * D))).toBe(
      "Nothing at this time from fire detections, which cover the 24 hours to 09:36 UTC on 22 Nov 2026, or mapped perimeters, which cover the perimeters of 22 Nov 2026.");
    expect(emptySentence(emptyAt(spans, T))).toBeNull();
  });
});
