import { describe, expect, it } from "vitest";
import { agoText, kindWord, leadEvent, leadLine, orbitPlan, pictureTime, plainWords, seeSentence } from "./describe";
import type { EarthEvent, Report } from "./types";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 13, 12);
const at = (iso: string) => Date.parse(iso);
const report = (iso: string, lat: number, lon: number, value?: number, unit?: string): Report =>
  ({ at: at(iso), lat, lon, magnitude: value === undefined ? null : { value, unit: unit ?? "" } });
const base = { feed: "EONET" as const, sources: [], depthKm: null, tsunami: false };

const storm: EarthEvent = { ...base, id: "eonet-S", kind: "storm", title: "Typhoon Cempaka",
  reports: [report("2026-11-07T00:00:00Z", 10, 140, 25, "kts"), report("2026-11-11T12:00:00Z", 14, 136, 65, "kts")] };
const fire: EarthEvent = { ...base, id: "eonet-F", kind: "fire", title: "Wildfire Red Hill, Perry, Mississippi",
  reports: [report("2026-11-12T00:22:00Z", 31.1, -89.1, 519, "acres")] };
const burn: EarthEvent = { ...fire, id: "eonet-B", title: "Prescribed Fire Cold Springs RX, Wasatch, Utah" };
const berg: EarthEvent = { ...base, id: "eonet-I", kind: "ice", title: "Iceberg B22A",
  reports: [report("2026-10-30T00:00:00Z", -74, -110), report("2026-11-06T00:00:00Z", -73, -110)] };
const volcano: EarthEvent = { ...base, id: "eonet-V", kind: "volcano", title: "Stromboli Volcano, Italy",
  reports: [report("2022-08-07T00:00:00Z", 38.79, 15.21)] };
const quake: EarthEvent = { ...base, id: "usgs-Q", feed: "USGS", kind: "quake", title: "M 6.4, 80 km S of Somewhere", depthKm: 35, tsunami: true,
  reports: [report("2026-11-12T22:10:00Z", -6, 130, 6.4, "mww")] };

describe("what an event is called", () => {
  it("says a planned burn is not a wildfire, and an iceberg is an iceberg", () => {
    expect([storm, fire, burn, berg, volcano, quake].map(kindWord)).toEqual(["Storm", "Wildfire", "Planned burn", "Iceberg", "Eruption", "Earthquake"]);
  });
});

describe("an event's card in plain words", () => {
  it("gives a storm's winds in knots and km/h, and how far its track runs", () => {
    const [first, second] = plainWords(storm);
    expect(first).toBe("Typhoon Cempaka was last reported on 11 Nov 2026, 12:00 UTC, with sustained winds of 65 knots (120 km/h).");
    expect(second).toMatch(/^Its track holds 2 reports since 7 Nov 2026, about \d{3} km: drag the clock to watch it move\.$/);
  });
  it("keeps the hour of a storm fix made at midnight UTC: only eruption starts and ice charts are plain dates", () => {
    const midnight = { ...storm, reports: [report("2026-11-08T00:00:00Z", 10, 140, 40, "kts")] };
    expect(plainWords(midnight)[0]).toBe("Typhoon Cempaka was last reported on 8 Nov 2026, 00:00 UTC, with sustained winds of 40 knots (74 km/h).");
  });
  it("treats a fire area of 0 as no area given", () => {
    const zero = { ...fire, reports: [report("2026-11-12T00:22:00Z", 31.1, -89.1, 0, "acres")] };
    expect(plainWords(zero)[0]).toBe("A wildfire reported on 12 Nov 2026, 00:22 UTC.");
  });
  it("gives a fire's area and how many 375 m pixels of the fire layer it spans", () => {
    expect(plainWords(fire)).toEqual([
      "A wildfire reported on 12 Nov 2026, 00:22 UTC, covering 519 acres (210 ha).",
      "If it is burning when NOAA-20 passes, the Active fires layer marks the pixels still alight; the whole area is about 15 pixels' worth of ground, each at least 375 m across.",
    ]);
    expect(plainWords(burn)[0]).toMatch(/^A planned burn, set on purpose to clear dead undergrowth, reported/);
  });
  it("says how far an iceberg has drifted, and what its letter means", () => {
    const words = plainWords(berg);
    expect(words[0]).toBe("Iceberg B22A was last reported on 6 Nov 2026.");
    expect(words[1]).toMatch(/^It has drifted about 111 km in 2 reports since 30 Oct 2026\. Antarctic icebergs are named for the quarter of the continent they broke from/);
  });
  it("names the list an eruption comes from and how long it has gone on", () => {
    expect(plainWords(volcano)[0]).toBe("The Smithsonian Global Volcanism Program lists Stromboli Volcano (Italy) as erupting since 7 Aug 2022.");
  });
  it("gives a quake's magnitude and depth, explains the tsunami flag, and says why a photo shows nothing", () => {
    const [first, second] = plainWords(quake);
    expect(first).toBe("A magnitude 6.4 earthquake 35 km deep, 80 km S of Somewhere, on 12 Nov 2026, 22:10 UTC. USGS flags it as a large quake in an ocean region, which is not a tsunami warning.");
    expect(second).toMatch(/Sentinel-1/);
  });
});

describe("seeing an event from orbit", () => {
  const all = new Set(["viirs_true_colour", "viirs_false_colour", "viirs_fires", "rain_rate"]);
  it("is set for early afternoon at the place, when the daily pictures are taken, kept on the same UTC day", () => {
    const day = Date.UTC(2026, 10, 11);
    expect(new Date(pictureTime(day, 0)).toISOString()).toBe("2026-11-11T13:30:00.000Z");
    expect(new Date(pictureTime(day, 136)).toISOString()).toBe("2026-11-11T04:26:00.000Z");
    expect(new Date(pictureTime(day, -170)).toISOString()).toBe("2026-11-11T00:50:00.000Z");
    expect(new Date(pictureTime(day, -157.4)).toISOString()).toBe("2026-11-11T23:59:00.000Z");
  });
  it("never sets the clock ahead of now: a fire reported this morning is shown on the afternoon before", () => {
    const morning = { ...fire, reports: [report("2026-11-12T00:22:00Z", 31.1, -89.1, 519, "acres")] };
    const plan = orbitPlan(morning, all, Date.parse("2026-11-12T10:00:00Z"));
    expect(new Date(plan.at).toISOString()).toBe("2026-11-11T19:26:00.000Z");
  });
  it("shows a storm in true colour with rain, on the day of its last report, with the sun up over it", () => {
    expect(orbitPlan(storm, all, NOW)).toMatchObject({ layers: ["viirs_true_colour", "rain_rate"], at: at("2026-11-11T04:26:00Z") });
  });
  it("shows an ongoing eruption yesterday (the newest whole day), in false colour with fires; missing layers are left out", () => {
    expect(orbitPlan(volcano, all, NOW)).toMatchObject({ layers: ["viirs_false_colour", "viirs_fires"], at: at("2026-11-12T12:29:00Z") });
    expect(orbitPlan(storm, new Set(["viirs_true_colour"]), NOW).layers).toEqual(["viirs_true_colour"]);
  });
  it("says what it will do before it is pressed", () => {
    expect(seeSentence(storm, orbitPlan(storm, all, NOW))).toBe("Flies there, switches on true colour and rain, and sets the clock to 11 Nov 2026, 04:26 UTC, early afternoon there, when the daily pictures are taken (paused).");
    expect(seeSentence(volcano, orbitPlan(volcano, all, NOW))).toMatch(/12 Nov 2026, 12:29 UTC/);
    expect(seeSentence(quake, orbitPlan(quake, all, NOW))).toBe("Flies there and sets the clock to the moment it struck.");
  });
  it("switches no picture on for a quake: there is nothing to see in one", () => {
    expect(orbitPlan(quake, all, NOW).layers).toEqual([]);
  });
});

describe("the event the landing invitation points at", () => {
  it("is the strongest storm reported in the last three days", () => {
    const weak = { ...storm, id: "eonet-W", reports: [report("2026-11-12T00:00:00Z", 0, 0, 30, "kts")] };
    expect(leadEvent([weak, fire, storm], Date.parse("2026-11-12T12:00:00Z"))?.id).toBe("eonet-S");
  });
  it("is introduced in one short line: how strong and how recent", () => {
    expect(leadLine(storm, Date.parse("2026-11-12T12:00:00Z"))).toBe("Sustained winds of 65 knots, last reported 24.0 h ago.");
    expect(leadLine(quake, NOW)).toBe("Magnitude 6.4, 13.8 h ago.");
  });
  it("else a quake of magnitude 6 or more from the last two days, else nothing", () => {
    expect(leadEvent([fire, quake], NOW)?.id).toBe("usgs-Q");
    expect(leadEvent([fire, quake], NOW + 3 * DAY)).toBeNull();
  });
});

describe("how long ago", () => {
  it("is hours under two days, days after", () => {
    expect(agoText(NOW - 3 * 3_600_000, NOW)).toBe("3.0 h ago");
    expect(agoText(NOW - 5 * DAY, NOW)).toBe("5.0 days ago");
  });
});
