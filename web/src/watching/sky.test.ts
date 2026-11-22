import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeObjects, type CatalogueRecords } from "../catalogue/decode";
import { constellationOf, gnssSky, overhead, skyTonight, tonightCandidates, tonightWindow } from "./sky";

const file = JSON.parse(readFileSync(new URL("../../public/data/feeds/catalogue.json", import.meta.url), "utf8")) as { records: CatalogueRecords; true_at: string };
const AT = Date.parse(file.true_at);
const objects = decodeObjects(file.records, "catalogue");

describe("the navigation satellites over a place", () => {
  it("names each one's constellation from its CelesTrak group", () => {
    const named = objects.filter((o) => o.cls === "navigation").map(constellationOf);
    expect(new Set(named)).toEqual(new Set(["GPS", "GLONASS", "Galileo", "BeiDou"]));
    expect(constellationOf(objects.find((o) => o.norad === 25544)!)).toBeNull();
  });

  it("lists only those above the horizon, highest first, and counts each constellation above 10°", () => {
    const sky = gnssSky(objects, 41.9, 12.5, AT);
    expect(sky.every((p) => p.elDeg >= 0 && p.azDeg >= 0 && p.azDeg < 360)).toBe(true);
    expect(sky.map((p) => p.elDeg)).toEqual([...sky.map((p) => p.elDeg)].sort((a, b) => b - a));
    // A full constellation of about 24 to 30 puts several above 10° anywhere at any time.
    for (const c of ["Galileo", "GPS"] as const) expect(overhead(sky, c)).toBeGreaterThanOrEqual(4);
  });
});

describe("Sky tonight", () => {
  it("looks at the visual group and both stations", () => {
    const norads = tonightCandidates(objects).map((o) => o.norad);
    expect(norads).toEqual(expect.arrayContaining([25544, 48274]));
    expect(norads.length).toBeGreaterThan(50);
  });

  it("gives the eye's passes of the next day in order of rising", async () => {
    const stations = objects.filter((o) => o.norad === 25544 || o.norad === 48274);
    const passes = await skyTonight(stations, 41.9, 12.5, AT, new AbortController().signal);
    expect(passes.every((p) => p.visible && p.riseMs >= AT - 15 * 60_000)).toBe(true);
    expect(passes.map((p) => p.riseMs)).toEqual([...passes.map((p) => p.riseMs)].sort((a, b) => a - b));
  });

  it("stops when aborted", async () => {
    const abort = new AbortController();
    abort.abort(new Error("left"));
    await expect(skyTonight(tonightCandidates(objects), 41.9, 12.5, AT, abort.signal)).rejects.toThrow("left");
  });
});

describe("Sky tonight's window", () => {
  const H = 3_600_000;
  it("starts half an hour before the clock's six-hour block, so a pass under way at its start keeps its true rise", () => {
    const w = tonightWindow(Date.UTC(2026, 10, 22, 19, 40));
    expect(w.block).toBe(Date.UTC(2026, 10, 22, 18));
    expect(w.fromMs).toBe(Date.UTC(2026, 10, 22, 17, 30));
  });
  it("reaches half an hour past a day after the block's end, so the next 24 hours of the clock are always inside it", () => {
    const at = Date.UTC(2026, 10, 22, 23, 59);
    const w = tonightWindow(at);
    expect(w.fromMs + w.hours * H).toBeGreaterThanOrEqual(at + 24 * H + H / 2);
  });
  it("keeps one block for every clock time inside it", () => {
    expect(tonightWindow(Date.UTC(2026, 10, 22, 0)).block).toBe(tonightWindow(Date.UTC(2026, 10, 22, 5, 59)).block);
  });
});
