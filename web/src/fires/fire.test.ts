import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeFires, fireShownAt, fireSummary, isFireRecords, pointPx, satelliteWords, type FireRecords } from "./fire";

const file = JSON.parse(readFileSync(new URL("../../public/data/feeds/fires.json", import.meta.url), "utf8")) as { records: unknown };
const records = (over: Partial<FireRecords> = {}): FireRecords => ({
  base: "2026-11-22T03:12:00Z", grid_deg: 0.05, detections: 35, fires: 2,
  id: ["f123", "f456"], lat: [38.03, -19.0], lon: [-119.99, 122.3], span_km: [4.2, 0], area_km: [0, 0], n: [34, 1],
  frp_max: [56.0, 2.1], frp_sum: [410.5, 2.1], first: [0, 300], last: [688, 300], sats: [1 | 2 | 4, 8], night: [12, 0],
  ...over,
});
const H = 3_600_000;
const BASE = Date.UTC(2026, 10, 22, 3, 12);

describe("reading the fires file", () => {
  it("accepts the committed sample", () => {
    expect(isFireRecords(file.records)).toBe(true);
    expect(decodeFires(file.records as FireRecords).length).toBeGreaterThan(1_000);
  });

  it("refuses columns of different lengths, a place off the Earth, a bad id or a time before the base", () => {
    expect(isFireRecords(records())).toBe(true);
    expect(isFireRecords(records({ lat: [38.03] }))).toBe(false);
    expect(isFireRecords(records({ lat: [38.03, 95] }))).toBe(false);
    expect(isFireRecords(records({ id: ["f123", "<b>"] }))).toBe(false);
    expect(isFireRecords(records({ first: [0, -5] }))).toBe(false);
    expect(isFireRecords(records({ last: [688, 200] }))).toBe(false);
    expect(isFireRecords(records({ base: "yesterday" }))).toBe(false);
    expect(isFireRecords(records({ id: ["f123", "f123"] }))).toBe(false); // ids are unique within a file
    expect(isFireRecords(records({ n: [34, 0], night: [12, 0] }))).toBe(false); // a fire is seen at least once
    expect(isFireRecords(records({ sats: [99, 8] }))).toBe(false);
  });

  it("gives each fire its times as instants", () => {
    const [f] = decodeFires(records());
    expect(f.firstMs).toBe(BASE);
    expect(f.lastMs).toBe(BASE + 688 * 60_000);
  });
});

describe("a fire in words", () => {
  it("names the satellites that saw it", () => {
    expect(satelliteWords(1 | 2 | 4)).toBe("VIIRS on NOAA-20 and NOAA-21 and MODIS on Terra");
    expect(satelliteWords(8)).toBe("MODIS on Aqua");
    expect(satelliteWords(0)).toBe("satellites not stated");
  });

  it("says how often, by whom, when and how strong", () => {
    const [f, one] = decodeFires(records());
    expect(fireSummary(f)).toBe("Seen 34 times by VIIRS on NOAA-20 and NOAA-21 and MODIS on Terra; first at 03:12 UTC, last at 14:40; strongest 56 MW.");
    expect(fireSummary(one)).toBe("Seen once, at 08:12 UTC, by MODIS on Aqua; 2.1 MW.");
  });

  it("draws a stronger fire larger, within bounds", () => {
    expect(pointPx(0)).toBe(3);
    expect(pointPx(410)).toBeGreaterThan(pointPx(2));
    expect(pointPx(1e6)).toBe(9);
  });
});

describe("which fires the globe draws at the clock's time", () => {
  const [f] = decodeFires(records());
  it("from its first detection until a day after its last", () => {
    expect(fireShownAt(f, BASE - 1)).toBe(false);
    expect(fireShownAt(f, BASE)).toBe(true);
    expect(fireShownAt(f, f.lastMs + 24 * H)).toBe(true);
    expect(fireShownAt(f, f.lastMs + 24 * H + 1)).toBe(false);
  });
});
