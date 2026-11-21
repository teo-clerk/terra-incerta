import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ElementsFile, SatelliteRecord } from "../lib/types";
import { subPoint, track } from "../satellites/orbit";
import { solarElevationDeg } from "../satellites/sun";
import { SATELLITE_WORD_TEXT, satelliteStatus, type SatelliteWord } from "./status";

const here = dirname(fileURLToPath(import.meta.url));
const elements = JSON.parse(readFileSync(join(here, "..", "..", "public", "data", "elements.json"), "utf8")) as ElementsFile;
const record = (name: string) => elements.satellites.find((s) => s.name.startsWith(name)) as SatelliteRecord;
const DAY = 86_400_000;

/** The first minute after ``from`` at which the satellite's sub-point is sunlit (or dark). */
function when(name: string, from: Date, lit: boolean): Date {
  const t = track(record(name))!;
  for (let m = 0; m < 200; m++) {
    const at = new Date(from.getTime() + m * 60_000);
    const p = subPoint(t, at)!;
    if ((solarElevationDeg(at, p.lat, p.lon) > 10) === lit) return at;
  }
  throw new Error("no such minute");
}

describe("what a satellite is doing, in a word and a sentence", () => {
  it("an optical satellite over the sunlit side is imaging", () => {
    const t = track(record("Sentinel-2C"))!;
    const s = satelliteStatus(t, t.record, when("Sentinel-2C", t.epoch, true));
    expect(s.word).toBe("IMAGING");
    expect(s.tone).toBe("go");
  });
  it("the same camera over the night side sees nothing, and says why", () => {
    const t = track(record("Sentinel-2C"))!;
    const s = satelliteStatus(t, t.record, when("Sentinel-2C", t.epoch, false));
    expect(s.word).toBe("NIGHT SIDE");
    expect(s.sentence).toMatch(/needs sunlight/);
  });
  it("a radar images day and night", () => {
    const t = track(record("Sentinel-1C"))!;
    expect(satelliteStatus(t, t.record, when("Sentinel-1C", t.epoch, false)).word).toBe("IMAGING");
  });
  it("retired and commissioning satellites say so, with the operator's note", () => {
    const ended = track(record("Sentinel-1A"))!;
    expect(satelliteStatus(ended, ended.record, ended.epoch)).toMatchObject({ word: "RETIRED", sentence: "Ended operations 29 June 2026." });
    const testing = track(record("Sentinel-3C"))!;
    expect(satelliteStatus(testing, testing.record, testing.epoch).word).toBe("TESTING");
  });
  it("an altimeter has a track, not an image strip", () => {
    const t = track(record("Sentinel-6A"))!;
    expect(satelliteStatus(t, t.record, t.epoch).word).toBe("TRACK ONLY");
  });
  it("past the orbit-data age limit it is withdrawn from the globe, with the reason", () => {
    const t = track(record("Sentinel-2C"))!;
    const s = satelliteStatus(t, t.record, new Date(t.epoch.getTime() + 25 * DAY));
    expect(s.word).toBe("WITHDRAWN");
    expect(s.tone).toBe("cancel");
    expect(s.sentence).toMatch(/beyond the .*-day limit/);
  });
  it("a satellite with no published elements is listed, not drawn", () => {
    const missing = { ...record("Sentinel-2C"), omm: null, epoch: null, missing_elements: true };
    expect(satelliteStatus(null, missing, new Date()).word).toBe("NO DATA");
  });
});

describe("a satellite's status as shown", () => {
  it("has a sentence-case word for every status code, while the code itself stays the same", () => {
    const codes: SatelliteWord[] = ["IMAGING", "NIGHT SIDE", "RETIRED", "TESTING", "TRACK ONLY", "WITHDRAWN", "NO DATA"];
    expect(Object.keys(SATELLITE_WORD_TEXT).sort()).toEqual([...codes].sort());
    for (const code of codes) {
      const text = SATELLITE_WORD_TEXT[code];
      expect(text.toLowerCase()).toBe(code.toLowerCase());
      expect(text[0]).toBe(text[0].toUpperCase());
      expect(text.slice(1)).toBe(text.slice(1).toLowerCase());
    }
  });
});
