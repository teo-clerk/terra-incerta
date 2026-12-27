import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FLOOD_FILE_TRUSTED_MS, FLOOD_RECENT_MS, FLOOD_SHOWN_FOR_MS } from "../families/clockRules";
import { decodeFloods, floodRecent, floodShownAt, imagedByThen, isFloodRecords, type FloodArea, type FloodRecords } from "./flood";

const file = JSON.parse(readFileSync(new URL("../../public/data/feeds/floods.json", import.meta.url), "utf8")) as { true_at: string; records: unknown };
const D = 86_400_000;
const square = (lon: number, lat: number, d = 0.01): [number, number][] => [[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]];
const area = (over: Partial<FloodArea> = {}): FloodArea => ({
  id: "EMSR936-1", activation: "EMSR936", activation_name: "Flood in Ecuador", year: 2026, countries: ["Ecuador"], aoi: 1, aoi_name: "Milagro",
  product: "DEL_MONIT01", monitoring: 1, imaged: "2026-11-18T23:33:00Z", imaged_from: null, sensors: ["TerraSAR-X"], resolutions: ["3.0 m"], later: null,
  mapped_ha: 100, drawn_ha: 99, patches: 2, within_m: 20, centre: [-79.68, -2.07], bbox: [-79.75, -2.17, -79.54, -2.05], polygons: [[square(-79.68, -2.07)]], ...over,
});
const records = (areas: FloodArea[] = [area()], over: Partial<FloodRecords> = {}): FloodRecords => ({
  mirror_built: "2026-12-26T05:06:14Z", window_days: 90, receded: 0, undated: 0, beyond: 0, unread: [], undrawn: [], areas, ...over,
});
/** A file with one thing wrong in its one area. */
const refused = (over: Record<string, unknown>) => expect(isFloodRecords(records([area(over as Partial<FloodArea>)])), JSON.stringify(over).slice(0, 80)).toBe(false);
/** ``n`` vertices round a circle, closed. */
const circle = (n: number): [number, number][] => {
  const points = Array.from({ length: n - 1 }, (_, i): [number, number] => [Math.cos(i / n * 6) * 0.1, Math.sin(i / n * 6) * 0.1]);
  return [...points, points[0]];
};
const numbered = (n: number, over: Partial<FloodArea> = {}) => Array.from({ length: n }, (_, i) => area({ id: `EMSR900-${i + 1}`, activation: "EMSR900", aoi: i + 1, ...over }));

describe("reading the floods file", () => {
  it("accepts the committed sample, newest image first", () => {
    expect(isFloodRecords(file.records)).toBe(true);
    const floods = decodeFloods((file.records as FloodRecords).areas);
    expect(floods.length).toBeGreaterThan(0);
    expect(imagedByThen(floods, Date.parse(file.true_at))).toBe(true);
    expect(floods.map((f) => f.imagedMs)).toEqual(floods.map((f) => f.imagedMs).sort((a, b) => b - a));
  });

  it("accepts a whole file, and the limits themselves", () => {
    expect(isFloodRecords(records())).toBe(true);
    expect(isFloodRecords(records(numbered(40), { undrawn: ["EMSR936-2"], unread: ["EMSR936"] }))).toBe(true);
    expect(isFloodRecords(records([area({ polygons: [[circle(3_000)]] })]))).toBe(true);
    expect(isFloodRecords(records([area({ polygons: Array.from({ length: 600 }, () => [square(0, 0)]) })]))).toBe(true);
    expect(isFloodRecords(records([area({ aoi_name: null, activation_name: null, imaged_from: "2026-11-17T05:12:00Z", later: { type: "FEP", imaged: "2026-11-20T00:00:00Z" } })]))).toBe(true);
  });

  it("refuses a head that is not the job's", () => {
    for (const over of [{ mirror_built: "yesterday" }, { window_days: 30 }, { receded: -1 }, { undated: 1.5 }, { beyond: null }, { unread: ["x"] },
      { undrawn: undefined }, { undrawn: ["EMSR936"] }, { undrawn: Array.from({ length: 41 }, (_, i) => `EMSR900-${i + 1}`) }, { areas: {} }]) {
      expect(isFloodRecords({ ...records(), ...over }), JSON.stringify(over).slice(0, 60)).toBe(false);
    }
    expect(isFloodRecords(null)).toBe(false);
    expect(isFloodRecords([area()])).toBe(false);
  });

  it("refuses more areas or vertices than the limits, and a repeated id", () => {
    expect(isFloodRecords(records(numbered(41)))).toBe(false);
    expect(isFloodRecords(records([area(), area()]))).toBe(false);
    refused({ polygons: [[circle(3_001)]] });
    refused({ polygons: Array.from({ length: 601 }, () => [square(0, 0)]) });
    // 21 areas of 3,000 are 63,000 vertices: each within its own limit, the file past the whole one.
    expect(isFloodRecords(records(numbered(21, { polygons: [[circle(3_000)]] })))).toBe(false);
    expect(isFloodRecords(records(numbered(20, { polygons: [[circle(3_000)]] })))).toBe(true);
  });

  it("refuses an id that is not its activation and area", () => {
    refused({ id: "EMSR936-2" });
    refused({ id: "EMSR1-1", activation: "EMSR1" });
    refused({ id: "EMSR936-0", aoi: 0 });
    refused({ id: "EMSR936-1000", aoi: 1000 });
    refused({ activation: "EMSR936/.." , id: "EMSR936/..-1" });
    refused({ aoi: 1.5, id: "EMSR936-1.5" });
  });

  it("refuses an area that is not a delineation, or whose words are not words", () => {
    for (const over of [{ product: "GRA_PRODUCT" }, { product: "DEL_product" }, { monitoring: -1 }, { year: "2026" }, { countries: "Ecuador" },
      { countries: [""] }, { aoi_name: 7 }, { activation_name: "x".repeat(501) }, { sensors: [null] }, { resolutions: null }, { patches: -1 }, { within_m: 0 }, { within_m: 12.5 }, { within_m: 10_010 }, { within_m: undefined },
      { later: { type: "DEL", imaged: "2026-11-20T00:00:00Z" } }, { later: { type: "GRA", imaged: "soon" } }]) refused(over);
  });

  it("refuses a time that is not a UTC second, or first images that are not before the last", () => {
    refused({ imaged: "2026-11-18" });
    refused({ imaged: "2026-13-40T00:00:00Z" });
    refused({ imaged_from: "2026-11-18T23:33:00Z" });
    refused({ imaged_from: "2026-11-19T00:00:00Z" });
  });

  it("refuses hectares that are not finite, negative, or far more drawn than mapped", () => {
    refused({ mapped_ha: -1 });
    refused({ drawn_ha: -1 });
    refused({ mapped_ha: Number.POSITIVE_INFINITY });
    refused({ drawn_ha: Number.NaN });
    // Simplified outlines gain as well as lose: up to 5 % and 0.1 ha more, and no further.
    expect(isFloodRecords(records([area({ mapped_ha: 100, drawn_ha: 150.1 })]))).toBe(true);
    refused({ mapped_ha: 100, drawn_ha: 150.2 });
  });

  it("refuses a shape or a place that is not on Earth", () => {
    refused({ centre: [0, 95] });
    refused({ centre: [0] });
    refused({ bbox: [0, 0, 1] });
    refused({ bbox: [1, 0, 0, 1] });
    refused({ bbox: [0, -91, 1, 1] });
    refused({ polygons: [] });
    refused({ polygons: [[]] });
    refused({ polygons: [[[[0, 0], [1, 0], [0, 0]]]] });
    refused({ polygons: [[[[0, 0], [1, 0], [1, 1], [0, 1]]]] });
    refused({ polygons: [[[[0, 0], [200, 0], [1, 1], [0, 0]]]] });
    refused({ polygons: [[[[0, 0], [1, "0"], [1, 1], [0, 0]]]] });
    refused({ polygons: [[square(0, 0), [[0, 0], [1, 0], [1, 1], [0, 1]]]] });
  });

  it("refuses an image later than the time the file is true for", () => {
    const at = Date.parse("2026-11-18T23:33:00Z");
    expect(imagedByThen([area()], at)).toBe(true);
    expect(imagedByThen([area()], at - 1_000)).toBe(false);
  });
});

describe("the flood extents' rules in time", () => {
  const imagedMs = Date.UTC(2026, 10, 18, 23, 33);
  const f = { imagedMs };

  it("draws an area from its image to 90 days after it", () => {
    const trueAt = imagedMs + FLOOD_SHOWN_FOR_MS;
    expect([imagedMs - 1, imagedMs, imagedMs + 90 * D, imagedMs + 90 * D + 1].map((ms) => floodShownAt(f, trueAt, ms))).toEqual([false, true, true, false]);
  });

  it("draws nothing once the clock is more than 7 days past the file's time", () => {
    const trueAt = imagedMs + D;
    expect(FLOOD_FILE_TRUSTED_MS).toBe(7 * D);
    expect([trueAt + 7 * D, trueAt + 7 * D + 1].map((ms) => floodShownAt(f, trueAt, ms))).toEqual([true, false]);
  });

  it("calls an image recent for 7 days by the wall clock", () => {
    expect(FLOOD_RECENT_MS).toBe(7 * D);
    expect([imagedMs, imagedMs + 7 * D, imagedMs + 7 * D + 1].map((ms) => floodRecent(f, ms))).toEqual([true, true, false]);
  });
});
