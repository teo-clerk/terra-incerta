import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lastLocalTime, SIGHTS, sightById } from "./sights";

const LAYER_IDS = new Set((JSON.parse(readFileSync("public/data/layers.json", "utf8")) as { layers: { id: string }[] }).layers.map((l) => l.id));

describe("places worth a look", () => {
  it("are about ten, each with a unique link-safe id, a place on Earth, and both why and what to look for", () => {
    expect(SIGHTS.length).toBeGreaterThanOrEqual(10);
    expect(new Set(SIGHTS.map((s) => s.id)).size).toBe(SIGHTS.length);
    for (const s of SIGHTS) {
      expect(s.id).toMatch(/^[a-z][a-z-]{1,30}$/);
      expect(Math.abs(s.lat)).toBeLessThanOrEqual(90);
      expect(Math.abs(s.lon)).toBeLessThanOrEqual(180);
      expect(s.why.length).toBeGreaterThan(40);
      expect(s.look.length).toBeGreaterThan(40);
      expect(s.view.pitchDeg).toBeLessThan(0);
      expect(s.view.rangeKm).toBeGreaterThan(0);
    }
  });
  it("only switch on layers the page has", () => {
    for (const s of SIGHTS) for (const id of s.layers) expect(LAYER_IDS.has(id), `${s.id}: ${id}`).toBe(true);
  });
  it("are found by id, and an unknown id finds nothing", () => {
    expect(sightById("etna")?.name).toBe("Etna");
    expect(sightById("constructor")).toBeUndefined();
  });
});

describe("the last time a place had a given local solar time", () => {
  const now = Date.parse("2026-11-13T22:30:00Z");
  it("is earlier today when that time has passed there", () => {
    expect(new Date(lastLocalTime(now, 0, 13.5)).toISOString()).toBe("2026-11-13T13:30:00.000Z");
  });
  it("is yesterday when it has not come yet today, and never later than now", () => {
    expect(new Date(lastLocalTime(now, -90, 22)).toISOString()).toBe("2026-11-13T04:00:00.000Z");
    expect(new Date(lastLocalTime(now, -120, 23)).toISOString()).toBe("2026-11-13T07:00:00.000Z");
    expect(lastLocalTime(now, 150, 13.5)).toBeLessThanOrEqual(now);
    expect(now - lastLocalTime(now, 150, 13.5)).toBeLessThan(86_400_000);
  });
});
