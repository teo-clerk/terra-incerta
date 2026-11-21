import { describe, expect, it } from "vitest";
import { comparisonRows, METRICS, metricName, verdictWords } from "./words";

describe("the Arena in words", () => {
  it("names every metric the results file uses, with a plain line on what it measures", () => {
    for (const id of ["p_at_k", "ap", "boyce", "auc", "change_ap"]) {
      expect(metricName(id)).not.toBe(id);
      expect(METRICS.find((m) => m.id === id)?.plain.length).toBeGreaterThan(40);
    }
    expect(metricName("something_new")).toBe("something_new");
  });
  it("reads a comparison's rows from its name", () => {
    expect(comparisonRows("row07-row08")).toEqual([7, 8]);
    expect(comparisonRows("row11-row07")).toEqual([11, 7]);
    expect(comparisonRows("nonsense")).toBeNull();
  });
  it("says which row scores higher instead of a > b", () => {
    expect(verdictWords("row07-row10", "a > b")).toBe("Row 7 scores higher");
    expect(verdictWords("row14-row13", "a < b")).toBe("Row 13 scores higher");
    expect(verdictWords("row07-row08", "no detectable difference at this sample size")).toBe("No detectable difference at this sample size");
    expect(verdictWords("nonsense", "a > b")).toBe("a > b");
    expect(verdictWords("row07-row08", undefined)).toBe("—");
  });
});
