import { describe, expect, it } from "vitest";
import { cellAtTime, gnssAt, gnssSpan, isGnssRecords, KEEP_MS, type GnssRecords } from "./file";

const T = Date.parse("2026-11-23T09:00:00Z");

function records(over: Partial<GnssRecords["scan"]> = {}): GnssRecords {
  return {
    scan: { from: "2026-11-23T09:00:00Z", seconds: 150, circles: [[55.8, 25.3, 463]], circles_asked: 18, edge_km: 50, aircraft: 12, degraded: 3, ...over },
    cells: [
      { id: "e50:4,13", lat: 59.53, lon: 26.06, ring: [[59.9, 26.0], [59.7, 26.8], [59.3, 26.8], [59.1, 26.1], [59.3, 25.3], [59.7, 25.3]], aircraft: 10, degraded: 3, percent: 20, level: "high" },
      { id: "e50:3,13", lat: 60.1, lon: 24.9, ring: [[60.5, 24.8], [60.3, 25.6], [59.9, 25.6], [59.7, 24.9], [59.9, 24.1], [60.3, 24.1]], aircraft: 2, degraded: 0, percent: 0, level: "low" },
    ],
  };
}

describe("the interference map's file, read as strictly as the job writes it", () => {
  it("takes a scan and its cells", () => {
    expect(isGnssRecords(records())).toBe(true);
  });

  it("refuses a cell it could not draw or would draw wrongly", () => {
    const bad = (cell: Record<string, unknown>) => {
      const r = records();
      return isGnssRecords({ ...r, cells: [{ ...r.cells[0], ...cell }] });
    };
    expect(bad({ id: "x" })).toBe(false);
    expect(bad({ lat: "59.5" })).toBe(false);
    expect(bad({ level: "severe" })).toBe(false);
    expect(bad({ degraded: 11 })).toBe(false);
    expect(bad({ ring: [[59.9, 26.0]] })).toBe(false);
    expect(bad({ ring: [[59.9, 26.0], [59.7, 26.8], [59.3, 26.8], [59.1, 26.1], [59.3, 25.3], [59.7, Number.NaN]] })).toBe(false);
    expect(bad({ percent: 120 })).toBe(false);
    const r = records();
    expect(isGnssRecords({ ...r, cells: [r.cells[0], r.cells[0]] })).toBe(false);
  });

  it("refuses a scan that does not add up", () => {
    expect(isGnssRecords(records({ aircraft: 11 }))).toBe(false);
    expect(isGnssRecords(records({ from: "yesterday" }))).toBe(false);
    expect(isGnssRecords(records({ edge_km: 0 }))).toBe(false);
  });
});

describe("when the map is drawn", () => {
  const scanMs = T;
  it("from the scan's time, at full strength at first, then fading, and not after a few hours", () => {
    expect(gnssAt(scanMs, scanMs - 60_000, T + 3_600_000).draw).toBe(false);
    expect(gnssAt(scanMs, scanMs, T).alpha).toBe(1);
    const later = gnssAt(scanMs, scanMs + KEEP_MS * 0.8, scanMs + KEEP_MS * 0.8);
    expect(later.draw).toBe(true);
    expect(later.alpha).toBeLessThan(1);
    expect(gnssAt(scanMs, scanMs + KEEP_MS + 60_000, scanMs + KEEP_MS + 60_000).draw).toBe(false);
  });

  it("with the clock ahead of now, as of now: the scan is not aged by a clock that runs fast", () => {
    const now = scanMs + 30 * 60_000;
    expect(gnssAt(scanMs, now + 86_400_000, now)).toEqual(gnssAt(scanMs, now, now));
  });

  it("tells the clock which time it covers", () => {
    const span = gnssSpan(scanMs);
    expect(span.fromMs).toBe(scanMs);
    expect(span.toMs).toBe(scanMs + KEEP_MS);
    expect(span.covers).toBe("the six hours from a scan at 09:00 UTC, 23 Nov 2026");
  });
});

describe("a cell is a hexagon of the scan's size round its own middle", () => {
  const ok = (cell: Record<string, unknown>) => {
    const r = records();
    return isGnssRecords({ ...r, cells: [{ ...r.cells[0], ...cell }, r.cells[1]], scan: { ...r.scan, aircraft: 10 + 2 } });
  };
  it("refuses a far corner, a ring of one point, an id of another size, and a band that does not match its share", () => {
    expect(ok({})).toBe(true);
    expect(ok({ ring: [[70, 50], [59.7, 26.8], [59.3, 26.8], [59.1, 26.1], [59.3, 25.3], [59.7, 25.3]] })).toBe(false);
    expect(ok({ ring: Array.from({ length: 6 }, () => [59.5, 26.0]) })).toBe(false);
    expect(ok({ id: "e25:4,13" })).toBe(false);
    expect(ok({ level: "low" })).toBe(false);
    expect(ok({ percent: 5 })).toBe(false);
  });
});

describe("the cell under a place, at the clock's time", () => {
  it("is found by the grid while the scan is drawn, and not outside its hours", () => {
    const loaded = { records: records(), scanMs: T, file: {} as never };
    expect(cellAtTime(loaded, 59.53, 26.06, T + 60_000, T + 60_000)?.id).toBe("e50:4,13");
    expect(cellAtTime(loaded, 59.53, 26.06, T - 60_000, T + 60_000)).toBeNull();
    expect(cellAtTime(loaded, 59.53, 26.06, T + KEEP_MS + 1, T + KEEP_MS + 1)).toBeNull();
    expect(cellAtTime(loaded, 40, 0, T + 60_000, T + 60_000)).toBeNull();
  });
});

describe("every cell the job can write is read", () => {
  // The job (src/eoatlas/feeds/gnss.py `level`): bands on the unrounded share, writes it rounded to 0.1.
  const jobLevel = (n: number, d: number): [number, "low" | "medium" | "high"] => {
    const share = (100 * Math.max(0, d - 1)) / n;
    return [Math.round(share * 10) / 10, share > 10 ? "high" : share >= 2 ? "medium" : "low"];
  };
  it("near the band edges too: 2 of 51 is 1.96 %, written 2.0, and low", () => {
    const r = records();
    expect(jobLevel(51, 2)).toEqual([2, "low"]);
    for (let n = 1; n <= 160; n += 1) {
      for (let d = 0; d <= n; d += 1) {
        const [percent, level] = jobLevel(n, d);
        const cell = { ...r.cells[0], aircraft: n, degraded: d, percent, level };
        const ok = isGnssRecords({ ...r, cells: [cell], scan: { ...r.scan, aircraft: n, degraded: d } });
        if (!ok) throw new Error(`refused ${d} of ${n}`);
      }
    }
  });
});
