import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EarthEvent } from "../events/types";
import { fireSpan } from "../families/familySpans";
import type { Fire } from "../fires/fire";
import { storyProblems, type StoryContext } from "./format";
import { wildfireStory, type WildfireInputs } from "./wildfireStory";

const DAY = 86_400_000;
const NOW = Date.parse("2026-11-22T12:00:00Z");
const registry = JSON.parse(readFileSync(new URL("../../public/data/layers.json", import.meta.url), "utf8")) as
  { layers: (StoryContext["layers"][number] & { min_view_km?: number | null })[] };
const PERRY: EarthEvent = {
  id: "eonet-EONET_1", feed: "EONET", kind: "fire", title: "Wildfire 201W, Perry, Mississippi", depthKm: null, tsunami: false,
  sources: [{ name: "IRWIN", url: "https://irwin.doi.gov/observer/" }],
  reports: [
    { at: Date.parse("2026-11-13T00:00:00Z"), lat: 31.18, lon: -89.02, magnitude: null },
    { at: Date.parse("2026-11-20T00:00:00Z"), lat: 31.2, lon: -89.0, magnitude: null },
  ],
};
const fire = (over: Partial<Fire>): Fire => ({
  id: "f1", lat: 31.21, lon: -89.01, spanKm: 1, areaKm: 0, detections: 4, frpMax: 18.4, frpSum: 40, firstMs: NOW - 20 * 3_600_000,
  lastMs: NOW - 3 * 3_600_000, satellites: 2, night: 1, ...over,
} as Fire);
const fires = (list: Fire[]): NonNullable<WildfireInputs["fires"]> => ({ trueAt: new Date(NOW - 2 * 3_600_000), fires: list });
const WINDOW = { startMs: NOW - 30 * DAY, stopMs: NOW + 7 * DAY };
/** The context the player checks a story against: the fire file's span as the clock's popover counts it. */
function ctx(f: NonNullable<WildfireInputs["fires"]>): StoryContext {
  const span = fireSpan(f.fires, f.trueAt.getTime());
  return { layers: registry.layers, window: WINDOW, spans: span ? { fires: { fromMs: span.fromMs, toMs: span.toMs } } : {} };
}

describe("a wildfire's story", () => {
  it("opens where and when the tracker first reported it, over that day's true colour", () => {
    const s = wildfireStory(PERRY, { fires: fires([fire({})]), window: WINDOW });
    expect(s.id).toBe("wildfire:eonet-EONET_1");
    const first = s.chapters[0];
    expect(first.clock).toEqual({ atMs: PERRY.reports[0].at });
    expect(first.layers).toEqual(["viirs_true_colour"]);
    expect(first.text).toContain("first reported Wildfire 201W, Perry, Mississippi here on 13 Nov 2026 (from IRWIN)");
    expect(first.confidence).toBe("reported");
    expect(first.camera).toMatchObject({ lat: 31.18, lon: -89.02, pitch: -90 });
  });

  it("then counts the heat detected within 10 km in the fire file's 24 hours, and shows the detections", () => {
    const s = wildfireStory(PERRY, { fires: fires([fire({}), fire({ id: "f2", detections: 3, frpMax: 30.2, satellites: 4 }), fire({ id: "far", lat: 33, lon: -86 })]), window: WINDOW });
    const heat = s.chapters[1];
    expect(heat.families).toEqual(["fires"]);
    expect(heat.clock).toEqual({ atMs: NOW - 2 * 3_600_000 });
    expect(heat.text).toBe("In the 24 hours to 10:00 UTC on 22 Nov 2026, NASA FIRMS has 7 detections of heat within 10 km of the fire's latest report, by VIIRS on NOAA-21 and MODIS on Terra; the strongest radiated 30 MW.");
    expect(heat.confidence).toBe("measured");
    expect(heat.source).toEqual(["fires", "eonet"]);
  });

  it("says so when nothing burned near it in that day, and leaves the heat out when the detections did not load", () => {
    const none = wildfireStory(PERRY, { fires: fires([fire({ lat: 33, lon: -86 })]), window: WINDOW });
    expect(none.chapters[1].text).toBe("In the 24 hours to 10:00 UTC on 22 Nov 2026, NASA FIRMS has no detection of heat within 10 km of the fire's latest report: it may be out, burning too low for the sensors to see, or under cloud.");
    const unloaded = wildfireStory(PERRY, { fires: null, window: WINDOW });
    expect(unloaded.chapters.map((c) => c.title)).toEqual(["Where it was first reported", "Before and after, at 10 m", "How badly it burned"]);
    expect(unloaded.note).toBe("The fire detections did not load, so the heat seen from orbit is left out.");
    expect(none.note).toBeNull();
  });

  it("shows the earliest day the clock reaches when the first report is older, and says so", () => {
    const late = { startMs: Date.parse("2026-11-16T00:00:00Z"), stopMs: WINDOW.stopMs };
    const first = wildfireStory(PERRY, { fires: null, window: late }).chapters[0];
    expect(first.clock).toEqual({ atMs: late.startMs });
    expect(first.text).toContain("first reported Wildfire 201W, Perry, Mississippi here on 13 Nov 2026");
    expect(first.text).toContain("The picture is the Earth on 16 Nov 2026, the earliest day the clock reaches, as VIIRS saw it");
    expect(first.text).not.toContain("that day's Earth");
  });

  it("looks from high enough that the day's true colour is drawn whole, not faded into the mosaic below it", () => {
    const minViewKm = registry.layers.find((l) => l.id === "viirs_true_colour")?.min_view_km ?? 0;
    expect(minViewKm).toBeGreaterThan(0);
    const s = wildfireStory(PERRY, { fires: fires([fire({})]), window: WINDOW });
    for (const c of s.chapters.filter((x) => !x.picture)) {
      expect(c.layers).toContain("viirs_true_colour");
      expect("alt" in c.camera && c.camera.alt / 1000).toBeGreaterThanOrEqual(2 * minViewKm);
    }
  });

  it("ends at 10 m, before and after then how badly it burned, over the box around the latest report, asking first", () => {
    const s = wildfireStory(PERRY, { fires: fires([fire({})]), window: WINDOW, pictureView: { lat: 31.15, lon: -88.95, alt: 31_000 } });
    const [pair, severity] = s.chapters.slice(2);
    expect(pair).toMatchObject({ title: "Before and after, at 10 m", picture: "pair", clock: "keep", layers: [], confidence: "measured", source: ["sentinel2", "eonet"] });
    expect(pair.camera).toEqual({ lat: 31.15, lon: -88.95, alt: 31_000, heading: 0, pitch: -90, roll: 0 });
    expect(pair.text).toContain("Burned ground shows red-brown");
    expect(severity).toMatchObject({ title: "How badly it burned", picture: "severity", clock: "keep", layers: [], confidence: "estimated", flightSec: 0 });
    expect(severity.camera).toEqual(pair.camera);
    expect(severity.text).toContain("Landsat in forests of the western United States");
    expect(severity.text).toContain("a floor, not a ceiling");
    // Without a view measured on this screen, the latest report is looked at from 40 km.
    expect(wildfireStory(PERRY, { fires: null, window: WINDOW }).chapters[1].camera).toEqual({ lat: 31.2, lon: -89.0, alt: 40_000, heading: 0, pitch: -90, roll: 0 });
  });

  it("passes the player's rules, its heat chapter inside the fire file's span", () => {
    const f = fires([fire({}), fire({ id: "far", lat: 33, lon: -86, firstMs: NOW - 23 * 3_600_000 })]);
    const c = ctx(f);
    expect(c.spans?.fires).toBeDefined();
    expect(storyProblems(wildfireStory(PERRY, { fires: f, window: WINDOW }), c)).toEqual([]);
    // A file whose detections all ended over a day before its time has nothing drawn then: the rules refuse it.
    const stale = fires([fire({ firstMs: NOW - 60 * 3_600_000, lastMs: NOW - 50 * 3_600_000 })]);
    expect(storyProblems(wildfireStory(PERRY, { fires: stale, window: WINDOW }), ctx(stale))).toEqual(["chapter 2: fires has nothing at its time"]);
  });
});
