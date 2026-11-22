import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Departure } from "../fieldguide/departures";
import type { Layer, SatelliteRecord } from "../lib/types";
import { track, type Tracked } from "../satellites/orbit";
import { storyProblems } from "./format";
import type { SatelliteSubject } from "./handle";
import { satelliteStory, type SatelliteInputs } from "./satelliteStory";

const registry = JSON.parse(readFileSync(new URL("../../public/data/layers.json", import.meta.url), "utf8")) as { layers: Layer[] };
const fleet = JSON.parse(readFileSync(new URL("../../public/data/elements.json", import.meta.url), "utf8")) as { satellites: SatelliteRecord[] };
const MIN = 60_000, H = 60 * MIN, DAY = 24 * H;
const tracked = (norad: number): Tracked => track(fleet.satellites.find((r) => r.norad === norad)!)!;
const S2C = tracked(60989);
const S1C = fleet.satellites.find((r) => r.name === "Sentinel-1C")!;
const START = S2C.epoch.getTime() + DAY;
const WINDOW = { startMs: START - 30 * DAY, stopMs: START + 7 * DAY };
const ESRIN = { lat: 41.83, lon: 12.67, name: "ESA ESRIN, Frascati" };
const row = (over: Partial<Departure> = {}): Departure => ({
  key: "60989", name: "Sentinel-2C", instrument: "MSI, optical", daylightOnly: true, at: new Date(START + 26 * H), status: "SCHEDULED",
  tone: "normal", why: "Forecast from orbit data 2.1 days old at the time of the pass.", remark: "Orbit data 2.1 d old", ...over,
});
const subject = (over: Partial<SatelliteSubject> = {}): SatelliteSubject => ({ kind: "satellite", satellite: S2C, place: ESRIN, row: row(), startMs: START, ...over });
const frame: SatelliteInputs["frame"] = (r) => ({ lat: (r.south + r.north) / 2, lon: (r.west + r.east) / 2, alt: 1_500_000 });
const disc: SatelliteInputs["disc"] = (lat, lon) => ({ lat, lon, alt: 20_000_000, heading: 0, pitch: -97, roll: 0 });
const inputs = (over: Partial<SatelliteInputs> = {}): SatelliteInputs => ({ window: WINDOW, frame, disc, reduceMotion: false, ...over });
const ctx = { layers: registry.layers, window: WINDOW };

describe("a satellite ridden round one orbit, then over the place its card names", () => {
  it("rides it round exactly one orbital period in one chapter, and the rules let it play", () => {
    const s = satelliteStory(subject(), inputs());
    expect(s.id).toBe("satellite:60989");
    expect(s.chapters.map((c) => c.title)).toEqual(["One orbit", "Next over ESA ESRIN, Frascati"]);
    const [ride] = s.chapters;
    expect(ride.camera).toEqual({ ride: 60989 });
    expect(ride.clock).not.toBe("keep");
    const clock = ride.clock as { atMs: number; untilMs: number };
    expect(clock.atMs).toBe(START);
    // Sentinel-2's period is a little over 100 minutes.
    expect((clock.untilMs - START) / MIN).toBeGreaterThan(100);
    expect((clock.untilMs - START) / MIN).toBeLessThan(101.5);
    expect(ride.holdSec).toBe(20);
    expect(ride.text).toMatch(/^The camera rides Sentinel-2C round one whole orbit, [78]\d\d km up: 10\d minutes in 20 seconds, the clock 30\d times faster/);
    expect(ride.text).toContain("where the sun is up; on the night side it images nothing");
    expect(ride.confidence).toBe("forecast");
    expect(ride.source).toEqual(["elements"]);
    expect(storyProblems(s, ctx)).toEqual([]);
    expect(s.note).toBeNull();
  });

  it("with reduced motion keeps the camera still above it rather than riding", () => {
    const [ride] = satelliteStory(subject(), inputs({ reduceMotion: true })).chapters;
    expect(ride.camera).toMatchObject({ alt: 20_000_000, pitch: -97 });
    expect(ride.text).toMatch(/^The camera stays still above where Sentinel-2C starts while it goes round one whole orbit, behind the Earth and back/);
  });

  it("sweeps the minutes around its next pass over the place, in the card's own words", () => {
    const pass = satelliteStory(subject(), inputs()).chapters[1];
    const at = START + 26 * H;
    expect(pass.clock).toEqual({ atMs: at - 4 * MIN, untilMs: at + 4 * MIN });
    expect(pass.text).toContain("Sentinel-2C next images ESA ESRIN, Frascati at ");
    expect(pass.text).toContain("Forecast from orbit data 2.1 days old at the time of the pass.");
    expect("ride" in pass.camera).toBe(false);
    expect(pass.confidence).toBe("forecast");
  });

  it("says when it has no pass, and when the clock cannot reach the one it has", () => {
    const none = satelliteStory(subject({ row: row({ at: null, status: "NO PASS 72H", why: "No daylight pass over this place in the next 72 hours." }) }), inputs());
    expect(none.chapters[1].clock).toBe("keep");
    expect(none.chapters[1].text).toContain("No daylight pass over this place in the next 72 hours.");
    expect(storyProblems(none, ctx)).toEqual([]);
    const far = satelliteStory(subject(), inputs({ window: { startMs: WINDOW.startMs, stopMs: START + 2 * H } }));
    expect(far.chapters[1].clock).toBe("keep");
    expect(far.note).toBe("The clock cannot reach its next pass, so the pass is told but not shown.");
    expect(storyProblems(far, { ...ctx, window: { startMs: WINDOW.startMs, stopMs: START + 2 * H } })).toEqual([]);
    const unknown = satelliteStory(subject({ row: null }), inputs());
    expect(unknown.chapters[1].text).toContain("Its passes over ESA ESRIN, Frascati are not known.");
    expect(unknown.chapters[1].title).toBe("Passes over ESA ESRIN, Frascati");
  });

  it("says a pass under way is now, not next", () => {
    const now = satelliteStory(subject({ row: row({ at: new Date(START - 2 * MIN), status: "IMAGING NOW" }) }), inputs()).chapters[1];
    expect(now.title).toBe("Over ESA ESRIN, Frascati now");
    expect(now.text).toContain("Sentinel-2C is imaging ESA ESRIN, Frascati now, since ");
  });

  it("cuts a long place name, so the title and text keep to the rules", () => {
    const long = { ...ESRIN, name: "Near the long road between two villages whose names are both very long indeed" };
    const s = satelliteStory(subject({ place: long }), inputs());
    expect(s.chapters[1].title).toBe("Next over Near the long road between two villages…");
    expect(storyProblems(s, ctx)).toEqual([]);
  });

  it("starts earlier when a whole orbit from the clock's time would pass the window's end", () => {
    const w = { startMs: WINDOW.startMs, stopMs: START + 30 * MIN };
    const s = satelliteStory(subject({ row: null }), inputs({ window: w }));
    const clock = s.chapters[0].clock as { atMs: number; untilMs: number };
    expect(clock.untilMs).toBeLessThanOrEqual(w.stopMs);
    expect(clock.atMs).toBeLessThan(START);
    expect(s.note).toMatch(/^The clock's window ends within an orbit of the clock's time, so the ride starts 7\d minutes earlier\.$/);
    expect(storyProblems(s, { ...ctx, window: w })).toEqual([]);
  });

  it("says a retired satellite images nothing, rather than painting a strip it does not make", () => {
    const s1a = track(fleet.satellites.find((r) => r.name === "Sentinel-1A")!)!;
    const s = satelliteStory(subject({ satellite: s1a, row: null, startMs: s1a.epoch.getTime() + DAY }), inputs());
    expect(s.chapters[0].text).toContain("It is not imaging now, so nothing is painted beneath it.");
    expect(s.note).toBeNull();
  });

  it("names what a radar paints, day and night", () => {
    const s1c = track(S1C)!;
    const s = satelliteStory(subject({ satellite: s1c, row: null, startMs: s1c.epoch.getTime() + DAY }), inputs());
    expect(s.chapters[0].text).toContain("The strip its radar images is painted beneath it, day and night.");
  });
});
