import { describe, expect, it } from "vitest";
import { aircraftAt, aircraftSpan, isAircraftRecords, KEEP_MS, planesOf, type AircraftRecords } from "./file";

const FROM = "2026-11-23T09:00:00Z";
const T = Date.parse(FROM);

function records(over: Partial<AircraftRecords> = {}): AircraftRecords {
  return {
    scan: { from: FROM, seconds: 150, circles: [[55.8, 25.3, 463]], circles_asked: 18, aircraft: 2 },
    id: ["4ca7b5", "~a1b2c3"], callsign: ["RYR12AB", null], type: ["B738", null], alt_ft: [36000, 1200], gs_kt: [451, null],
    track: [93, null], lat: [55.123, 59.5], lon: [24.5, 26.0], t: [-2, 40], source: ["adsb", "mlat"],
    ...over,
  };
}

describe("the aircraft file, read as strictly as the job writes it", () => {
  it("takes a scan and its columns", () => {
    expect(isAircraftRecords(records())).toBe(true);
  });

  it("refuses columns that do not line up, odd words, or places it would draw wrongly", () => {
    expect(isAircraftRecords(records({ t: [-2] }))).toBe(false);
    expect(isAircraftRecords(records({ id: ["4ca7b5", "4ca7b5"] }))).toBe(false);
    expect(isAircraftRecords(records({ callsign: ["<b>", null] }))).toBe(false);
    expect(isAircraftRecords(records({ type: ["Boeing", null] }))).toBe(false);
    expect(isAircraftRecords(records({ lat: [55.1, Number.NaN] }))).toBe(false);
    expect(isAircraftRecords(records({ lon: [24.5, 120] }))).toBe(false);
    expect(isAircraftRecords(records({ track: [360, null] }))).toBe(false);
    expect(isAircraftRecords({ ...records(), source: ["adsb", "radar"] })).toBe(false);
    expect(isAircraftRecords(records({ alt_ft: [36000, 1.5] }))).toBe(false);
    expect(isAircraftRecords({ ...records(), scan: { ...records().scan, aircraft: 3 } })).toBe(false);
  });

  it("turns the columns into one record per aircraft, each with its report's time", () => {
    const [a, b] = planesOf(records());
    expect(a).toEqual({ id: "4ca7b5", callsign: "RYR12AB", type: "B738", altFt: 36000, gsKt: 451, track: 93, lat: 55.123, lon: 24.5, atMs: T - 2000, source: "adsb" });
    expect(b.callsign).toBeNull();
    expect(b.atMs).toBe(T + 40_000);
  });
});

describe("when the picture is drawn", () => {
  it("from the scan, at full strength at first, fading, gone after the job's three hours", () => {
    expect(aircraftAt(T, T - 60_000, T + 3_600_000).draw).toBe(false);
    expect(aircraftAt(T, T, T).alpha).toBe(1);
    expect(aircraftAt(T, T + KEEP_MS * 0.9, T + KEEP_MS * 0.9).alpha).toBeLessThan(1);
    expect(aircraftAt(T, T + KEEP_MS + 1, T + KEEP_MS + 1).draw).toBe(false);
    expect(KEEP_MS).toBe(3 * 3_600_000);
  });

  it("a clock ahead of now counts as now", () => {
    expect(aircraftAt(T, T + 86_400_000, T + 600_000)).toEqual(aircraftAt(T, T + 600_000, T + 600_000));
  });

  it("tells the clock which time it covers", () => {
    expect(aircraftSpan(T)).toEqual({ label: "aircraft pictures", fromMs: T, toMs: T + KEEP_MS, covers: "the three hours from a scan at 09:00 UTC, 23 Nov 2026" });
  });
});
