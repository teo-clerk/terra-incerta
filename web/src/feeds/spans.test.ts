import { describe, expect, it } from "vitest";
import { emptyAt, emptySentence, type FamilySpan } from "./spans";

const H = 3_600_000;
const T = Date.UTC(2026, 10, 22, 12);
const spans: FamilySpan[] = [
  { label: "fire detections", fromMs: T - 24 * H, toMs: T, covers: "the 24 hours to 22 Nov 12:00 UTC" },
  { label: "launches", fromMs: T - 24 * H, toMs: T + 14 * 24 * H, covers: "21 Nov to 6 Dec" },
];

describe("which families have nothing at the clock's time", () => {
  it("lists the families whose span the time is outside", () => {
    expect(emptyAt(spans, T - 2 * 24 * H).map((s) => s.label)).toEqual(["fire detections", "launches"]);
    expect(emptyAt(spans, T + 2 * H).map((s) => s.label)).toEqual(["fire detections"]);
    expect(emptyAt(spans, T - H)).toEqual([]);
  });

  it("says so in one sentence, with what each covers", () => {
    expect(emptySentence(emptyAt(spans, T + 2 * H))).toBe("Nothing at this time from fire detections, which cover the 24 hours to 22 Nov 12:00 UTC.");
    expect(emptySentence(emptyAt(spans, T - 2 * 24 * H))).toBe(
      "Nothing at this time from fire detections, which cover the 24 hours to 22 Nov 12:00 UTC, or launches, which cover 21 Nov to 6 Dec.");
    expect(emptySentence([])).toBeNull();
  });
});
