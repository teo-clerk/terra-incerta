import { describe, expect, it } from "vitest";
import { mergeRanges } from "./ranges";

const b = (offset: number, count: number, key = `${offset}`) => ({ offset, count, key });

describe("merging tile reads into range requests", () => {
  it("joins tiles that sit next to each other in the file (GDAL leaves 8 bytes between them)", () => {
    const ranges = mergeRanges([b(1000, 500), b(1508, 400), b(1916, 300)]);
    expect(ranges).toEqual([{ start: 1000, end: 2216, blocks: [b(1000, 500), b(1508, 400), b(1916, 300)] }]);
  });

  it("keeps far-apart tiles separate, in file order, without duplicates", () => {
    const ranges = mergeRanges([b(900_000, 10), b(10, 20), b(10, 20)], 16_384);
    expect(ranges.map((r) => [r.start, r.end])).toEqual([[10, 30], [900_000, 900_010]]);
  });

  it("stops a range growing past its longest span", () => {
    const ranges = mergeRanges([b(0, 600), b(608, 600), b(1216, 600)], 16_384, 1_300);
    expect(ranges.map((r) => r.blocks.length)).toEqual([2, 1]);
  });
});
