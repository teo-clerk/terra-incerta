import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeCyclones, type Cyclone, type CycloneRecord } from "../cyclones/cyclone";
import type { EarthEvent } from "../events/types";
import type { Layer } from "../lib/types";
import { storyProblems } from "./format";
import { cycloneFor, stormStory, type StormInputs } from "./stormStory";

const registry = JSON.parse(readFileSync(new URL("../../public/data/layers.json", import.meta.url), "utf8")) as { layers: Layer[] };
const H = 3_600_000;
const NOW = Date.UTC(2026, 10, 22, 12);
const WINDOW = { startMs: NOW - 30 * 24 * H, stopMs: NOW + 7 * 24 * H };
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
const point = (h: number, lon: number, lat: number, cls = "TS") => ({ at: iso(NOW + h * H), lon, lat, class: cls });
const record = (over: Partial<CycloneRecord> = {}): CycloneRecord => ({
  id: "gdacs-1001350", name: "XAVIER-26", title: "Tropical Cyclone XAVIER-26", alert: "green", countries: "Cook Islands",
  agency: "JTWC", lat: -11.6, lon: -167.6, max_wind_kmh: 241, severity: null, issued: iso(NOW - 6 * H),
  track: [point(-54, -161, -8.5, "TD"), point(-42, -162.6, -8.9), point(-30, -164, -9.6), point(-18, -165.5, -10.4, "HU"), point(-6, -167.6, -11.6, "HU")],
  forecast: [point(6, -168.7, -11.8), point(18, -169.5, -12)],
  cone: [[[[-167, -11], [-170, -11.4], [-170.3, -12.9], [-167, -11]]]], report: null,
  ...over,
});
const gdacs = (over: Partial<CycloneRecord> = {}): Cyclone => decodeCyclones([record(over)], "GDACS")[0];
const XAVIER: EarthEvent = {
  id: "eonet-EONET_99001", feed: "EONET", kind: "storm", title: "Tropical Cyclone Xavier",
  reports: [{ at: NOW - 30 * H, lat: -9.7, lon: -164.1, magnitude: { value: 50, unit: "kts" } }, { at: NOW - 6 * H, lat: -11.5, lon: -167.5, magnitude: { value: 70, unit: "kts" } }],
  sources: [], depthKm: null, tsunami: false,
};
const frame: StormInputs["frame"] = (r) => ({ lat: (r.south + r.north) / 2, lon: (r.west + r.east) / 2, alt: 2_000_000 });
const inputs = (over: Partial<StormInputs> = {}): StormInputs => ({ cyclones: [gdacs()], window: WINDOW, nowMs: NOW, frame, layers: registry.layers, ...over });
const ctx = { layers: registry.layers, window: WINDOW };

describe("a storm's story", () => {
  it("finds the storm's own record by name and place, NHC's before GDACS's", () => {
    expect(cycloneFor(XAVIER, [gdacs()])?.id).toBe("gdacs-1001350");
    expect(cycloneFor(XAVIER, [gdacs({ name: "YOLANDA-26" })])).toBeNull();
    expect(cycloneFor(XAVIER, [gdacs({ track: [point(-6, -120, -11.6)] })])).toBeNull();
    const nhc = decodeCyclones([record({ id: "nhc-sp012026", name: "Xavier" })], "NHC")[0];
    expect(cycloneFor(XAVIER, [gdacs(), nhc])?.source).toBe("NHC");
  });

  it("steps along its track point by point, then its forecast and cone, its clouds now, and the wind", () => {
    const s = stormStory(XAVIER, inputs());
    expect(s).toMatchObject({ id: "storm-eonet-EONET_99001", kind: "storm", title: "Tropical Cyclone Xavier", note: null });
    expect(s.chapters.map((c) => c.title)).toEqual(["Its track so far", "Where it may go", "Its clouds now", "The wind around it"]);
    const [track, forecast, clouds, wind] = s.chapters;
    // From the second position, so the chapter opens on a stretch of track rather than one point.
    expect(track.clock).toEqual({ atMs: NOW - 42 * H, steps: [-42, -30, -18, -6].map((h) => NOW + h * H) });
    expect(track).toMatchObject({ layers: [], families: ["cyclones"], source: ["cyclones-gdacs"], confidence: "reported" });
    expect(track.text).toContain("JTWC, through GDACS, placed its centre 5 times");
    expect(track.text).toContain("winds up to 241 km/h (130 kn)");
    expect(forecast.clock).toEqual({ atMs: NOW - 6 * H });
    expect(forecast).toMatchObject({ families: ["cyclones"], confidence: "forecast" });
    expect(forecast.text).toContain("the pale cone where it should stay about two times in three");
    expect(clouds).toMatchObject({ layers: ["goes_east_infrared"], clock: { atMs: NOW }, confidence: "measured" });
    expect(clouds.text).toContain("from GOES-West");
    expect(clouds.text).toContain("Its centre was last placed 6.0 h ago");
    expect(wind).toMatchObject({ wind: true, clock: "keep", layers: [], source: ["wind"], confidence: "forecast", flightSec: 0 });
    expect(wind.camera).toEqual(clouds.camera);
    expect(wind.text).toContain("clockwise, as south of the equator");
    expect(storyProblems(s, ctx)).toEqual([]);
  });

  it("prefers the nearer of two records of one name, and keeps a cyclone file's track within the stepping rules", () => {
    const far = gdacs({ id: "gdacs-2", track: [point(-6, -164, -13)] });
    const nearer = gdacs({ id: "gdacs-3", track: [point(-6, -167.4, -11.6)] });
    expect(cycloneFor(XAVIER, [far, nearer])?.id).toBe("gdacs-3");
    // A file's track holds at most 80 points in rising time (cyclone.ts), so its steps never break format.ts's rules.
    const long = gdacs({ track: Array.from({ length: 80 }, (_, i) => point(-6 - (79 - i) * 6, -150 - i * 0.2, -10)), forecast: [], cone: null });
    expect(storyProblems(stormStory(XAVIER, inputs({ cyclones: [long] })), ctx)).toEqual([]);
  });

  it("keeps its clouds' time inside the clock's window, and says when the last position is not old", () => {
    const early = { startMs: NOW - 30 * 24 * H, stopMs: NOW - 2 * H };
    const s = stormStory(XAVIER, inputs({ window: early }));
    expect(s.chapters.find((c) => c.title === "Its clouds now")!.clock).toEqual({ atMs: NOW - 2 * H });
    expect(storyProblems(s, { ...ctx, window: early })).toEqual([]);
    const ahead = stormStory(XAVIER, inputs({ cyclones: [gdacs({ track: [point(-6, -166, -11), point(1, -167.6, -11.6)], forecast: [], cone: null })] }));
    expect(ahead.chapters.find((c) => c.title === "Its clouds now")!.text).toContain("Its centre was placed within the hour.");
  });

  it("says a forecast issued before the clock's reach is not told, rather than that there is none", () => {
    const old = stormStory(XAVIER, inputs({ window: { startMs: NOW - 3 * 24 * H, stopMs: NOW + 7 * 24 * H }, cyclones: [gdacs({ issued: new Date(NOW - 4 * 24 * H).toISOString().replace(/\.\d{3}Z$/, "Z") })] }));
    expect(old.note).toBe("Its forecast was issued outside the time the clock reaches, so where it may go is not told.");
  });

  it("frames the track across the date line as one short stretch, not the long way round", () => {
    const across = gdacs({ track: [point(-30, 178, -15), point(-18, 179.5, -15.5), point(-6, -179, -16)], forecast: [], cone: null, lon: -179, lat: -16 });
    const s = stormStory({ ...XAVIER, reports: [{ ...XAVIER.reports[1], lat: -16, lon: -179 }] }, inputs({ cyclones: [across] }));
    const cam = s.chapters[0].camera as { lon: number };
    expect(Math.abs(Math.abs(cam.lon) - 180)).toBeLessThan(10);
    expect(storyProblems(s, ctx)).toEqual([]);
  });

  it("says so when the forecast came without a cone, or there is no forecast", () => {
    expect(stormStory(XAVIER, inputs({ cyclones: [gdacs({ cone: null })] })).chapters[1].text).toContain("this forecast came without a cone");
    const none = stormStory(XAVIER, inputs({ cyclones: [gdacs({ forecast: [], cone: null })] }));
    expect(none.chapters.map((c) => c.title)).toEqual(["Its track so far", "Its clouds now", "The wind around it"]);
    expect(none.note).toBe("Its file has no forecast for it, so where it may go is not told.");
  });

  it("without its record, tells where NASA's tracker last placed it, and says why the track is missing", () => {
    const s = stormStory(XAVIER, inputs({ cyclones: [] }));
    expect(s.chapters.map((c) => c.title)).toEqual(["Where it is", "Its clouds now", "The wind around it"]);
    expect(s.chapters[0]).toMatchObject({ source: ["eonet"], confidence: "reported", clock: { atMs: NOW - 6 * H } });
    expect(s.chapters[0].text).toContain("with winds of 70 kn");
    expect(s.note).toMatch(/^No track or forecast for it is in the cyclone files/);
    expect(stormStory(XAVIER, inputs({ cyclones: null })).note).toBe("The cyclone files did not load, so its track and forecast are left out.");
    expect(storyProblems(s, ctx)).toEqual([]);
  });

  it("over the Indian Ocean, says no NASA disc sees its clouds, rather than showing them", () => {
    const far = gdacs({ name: "ZAKIA-26", track: [point(-18, 61, 14), point(-6, 62, 15)], forecast: [], cone: null, lon: 62, lat: 15 });
    const e = { ...XAVIER, title: "Cyclone Zakia", reports: [{ at: NOW - 6 * H, lat: 15, lon: 62, magnitude: null }] };
    const clouds = stormStory(e, inputs({ cyclones: [far] })).chapters.find((c) => c.title === "Its clouds now")!;
    expect(clouds.layers).toEqual([]);
    expect(clouds.text).toContain("none of NASA's three cloud discs sees the clouds well");
    expect(clouds.confidence).toBe("reported");
  });
});
