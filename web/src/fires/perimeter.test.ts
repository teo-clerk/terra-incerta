import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { areaWords, decodePerimeters, isPerimeterRecords, perimeterShownAt, perimeterSummary, type PerimeterRecord } from "./perimeter";

const file = JSON.parse(readFileSync(new URL("../../public/data/feeds/perimeters.json", import.meta.url), "utf8")) as { records: unknown };
const RING = [[-108.1, 35.2], [-108.0, 35.2], [-108.0, 35.3], [-108.1, 35.2]];
const record = (over: Partial<PerimeterRecord> = {}): PerimeterRecord => ({
  id: "2026-NMGNF-000123", name: "Fixture Fire", acres: 512.5, mapped_acres: 498.2, contained: 40, state: "NM", kind: "WF",
  discovered: "2026-11-10T00:00:00Z", updated: "2026-11-21T18:00:00Z", cause: "Natural", personnel: 380, complex: null,
  centre: [-108.05, 35.225], polygons: [[RING]], ...over,
});
const H = 3_600_000;
const TRUE_AT = Date.UTC(2026, 10, 22, 11);

describe("reading the perimeters file", () => {
  it("accepts the committed sample", () => {
    expect(isPerimeterRecords(file.records)).toBe(true);
    expect(isPerimeterRecords([record(), record()])).toBe(false); // ids are unique within a file
    expect(decodePerimeters(file.records as PerimeterRecord[]).length).toBeGreaterThan(20);
  });

  it("refuses a vertex off the Earth, an open ring, an outline past its cap and a bad containment", () => {
    expect(isPerimeterRecords([record({ polygons: [[[[-108, 35], [200, 35], [-108, 36], [-108, 35]]]] })])).toBe(false);
    expect(isPerimeterRecords([record({ polygons: [[[[-108, 35], [-107, 35], [-108, 36], [-107.5, 36]]]] })])).toBe(false);
    const big = Array.from({ length: 2_100 }, (_, i) => [-108 + Math.cos(i / 300) * 0.1, 35 + Math.sin(i / 300) * 0.1]);
    expect(isPerimeterRecords([record({ polygons: [[[...big, big[0]]]] })])).toBe(false);
    expect(isPerimeterRecords([record({ contained: 140 })])).toBe(false);
    expect(isPerimeterRecords([record({ centre: [-108, 95] })])).toBe(false);
  });

  it("flattens a perimeter's rings for the match, and gives its area in hectares, mapped before reported", () => {
    const [p] = decodePerimeters([record()]);
    expect(p.rings).toEqual([RING]);
    expect(p.hectares).toBeCloseTo(498.2 * 0.40468564, 3);
    expect(decodePerimeters([record({ mapped_acres: null })])[0].hectares).toBeCloseTo(512.5 * 0.40468564, 3);
  });
});

describe("a perimeter in words", () => {
  it("gives small areas in hectares and large ones in square kilometres", () => {
    expect(areaWords(201.6)).toBe("202 ha");
    expect(areaWords(41_280)).toBe("413 km²");
    expect(areaWords(null)).toBe("an area not reported");
  });

  it("says when it was mapped, how large and how contained", () => {
    expect(perimeterSummary(decodePerimeters([record()])[0])).toBe("Mapped 21 Nov 2026, 18:00 UTC: 202 ha, 40 % contained.");
    // A complex whose own outline is a small part of it (Esau Canyon, 22 Nov 2026: 29 acres outlined of 200,292).
    expect(perimeterSummary(decodePerimeters([record({ acres: 200_292, mapped_acres: 29.1 })])[0]))
      .toBe("Mapped 21 Nov 2026, 18:00 UTC: 12 ha outlined of 811 km² reported, 40 % contained.");
    // A mapped area of 0 is "not mapped": the reported size stands.
    expect(decodePerimeters([record({ mapped_acres: 0 })])[0].hectares).toBeCloseTo(512.5 * 0.40468564, 3);
    expect(perimeterSummary(decodePerimeters([record({ contained: null, updated: null })])[0])).toBe("202 ha; containment not reported.");
  });
});

describe("which perimeters the globe draws at the clock's time", () => {
  const [p] = decodePerimeters([record()]);
  it("within two days of the file's time, once the fire was discovered", () => {
    expect(perimeterShownAt(p, TRUE_AT, TRUE_AT + 47 * H)).toBe(true);
    expect(perimeterShownAt(p, TRUE_AT, TRUE_AT - 47 * H)).toBe(true);
    expect(perimeterShownAt(p, TRUE_AT, TRUE_AT + 49 * H)).toBe(false);
    const late = decodePerimeters([record({ discovered: "2026-11-21T20:00:00Z" })])[0];
    expect(perimeterShownAt(late, TRUE_AT, Date.UTC(2026, 10, 21, 12))).toBe(false);
  });
});
