import { describe, expect, it } from "vitest";
import {
  abstentionThreshold,
  fringeMm,
  groundSpeedKmS,
  leadingTermMax,
  losFromVertical,
  mixedCellCosine,
  nullMaxQuantile,
  nullSd,
  periodMinutes,
} from "./maths";

// The same numbers as tests/test_doc_numbers.py: the Lab and the package must agree.
describe("doc 01: embeddings", () => {
  it("σ0 = 1/√d", () => expect(nullSd(64)).toBeCloseTo(0.125, 10));
  it("leading-term law gives 0.73 for Italy", () => expect(leadingTermMax(3.02e7, 64)).toBeCloseTo(0.734, 3));
  it("exact null maximum (erratum E2) matches the Python Beta quantile", () => {
    expect(nullMaxQuantile(50_000, 64)).toBeCloseTo(0.495, 3);
    expect(nullMaxQuantile(3.02e7, 64)).toBeCloseTo(0.6164, 3);
  });
  it("mixed-cell table", () => {
    expect(mixedCellCosine(0.1)).toBeCloseTo(0.110, 3);
    expect(mixedCellCosine(0.25)).toBeCloseTo(0.316, 3);
    expect(mixedCellCosine(0.5)).toBeCloseTo(0.707, 3);
  });
});

describe("doc 00 and doc 03", () => {
  it("abstention threshold", () => expect(abstentionThreshold(5)).toBeCloseTo(0.8, 10));
  it("Sentinel-2 period and ground speed", () => {
    expect(periodMinutes(786)).toBeCloseTo(100.6, 1);
    expect(groundSpeedKmS(786)).toBeCloseTo(6.641, 3);
  });
  it("one C-band fringe and the LOS projection", () => {
    expect(fringeMm()).toBeCloseTo(27.75, 2);
    expect(losFromVertical(10, 39)).toBeCloseTo(7.77, 2);
  });
});

