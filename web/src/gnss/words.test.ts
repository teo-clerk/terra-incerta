import { describe, expect, it } from "vitest";
import { bandWords, cellAreaKm2, cellLead, cellTitle, scanLine } from "./words";

const scan = { from: "2026-11-23T09:00:00Z", circles: Array.from({ length: 12 }, () => [55, 25, 463] as [number, number, number]), circles_asked: 18, edge_km: 50 };

describe("the map's words", () => {
  it("say the measured counts first", () => {
    expect(cellTitle({ aircraft: 10, degraded: 3 })).toBe("3 of 10 aircraft reported low accuracy");
    expect(cellTitle({ aircraft: 1, degraded: 1 })).toBe("1 of 1 aircraft reported low accuracy");
    expect(cellLead({ aircraft: 10, degraded: 3, level: "high", percent: 20 }, scan)).toMatch(/^In one scan at 09:00 UTC, 23 Nov 2026, 10 aircraft were heard in this cell of about 6,500 km²; 3 of them reported low navigation accuracy\./);
  });

  it("then the band, by gpsjam.org's rule, with the one aircraft discounted", () => {
    expect(bandWords("high", 20)).toBe("High: 20 % after one aircraft is discounted (over 10 % is high in gpsjam.org's bands).");
    expect(bandWords("medium", 4)).toMatch(/^Medium: 4 %/);
    expect(bandWords("low", 0)).toMatch(/^Low: 0 %/);
  });

  it("say how much of the scan answered", () => {
    expect(scanLine(scan)).toBe("12 of 18 circles answered: the rest of Europe was not scanned.");
    expect(scanLine({ ...scan, circles: scan.circles.concat(scan.circles.slice(0, 6)) })).toBe("All 18 circles answered.");
  });

  it("give a hexagon's area from its edge", () => {
    expect(cellAreaKm2(50)).toBeCloseTo(6495.2, 1);
  });
});
