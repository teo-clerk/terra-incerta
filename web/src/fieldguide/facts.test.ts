import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ElementsFile } from "../lib/types";
import { track } from "../satellites/orbit";
import { localSolarTime, nodalPrecessionDegPerDay, orbitFacts } from "./facts";

const here = dirname(fileURLToPath(import.meta.url));
const elements = JSON.parse(readFileSync(join(here, "..", "..", "public", "data", "elements.json"), "utf8")) as ElementsFile;
const byName = (name: string) => {
  const record = elements.satellites.find((s) => s.name.startsWith(name));
  const t = record ? track(record) : null;
  if (!t) throw new Error(`${name} has no elements`);
  return t;
};

describe("live orbit facts from the elements (what the satellite card shows)", () => {
  it("Sentinel-2C: about 786 km up, 7.5 km/s, 100.6 minutes per orbit, sun-synchronous", () => {
    const t = byName("Sentinel-2C");
    const f = orbitFacts(t, t.epoch)!;
    expect(f.altitudeKm).toBeGreaterThan(770);
    expect(f.altitudeKm).toBeLessThan(810);
    expect(f.speedKmS).toBeGreaterThan(7.3);
    expect(f.speedKmS).toBeLessThan(7.6);
    expect(f.periodMin).toBeCloseTo(100.6, 0);
    expect(f.inclinationDeg).toBeCloseTo(98.6, 0);
    expect(f.sunSynchronous).toBe(true);
  });
  it("Sentinel-6A: higher, slower, tilted 66° and not sun-synchronous", () => {
    const t = byName("Sentinel-6A");
    const f = orbitFacts(t, t.epoch)!;
    expect(f.altitudeKm).toBeGreaterThan(1_300);
    expect(f.periodMin).toBeGreaterThan(110);
    expect(f.inclinationDeg).toBeCloseTo(66, 0);
    expect(f.sunSynchronous).toBe(false);
  });
});

describe("the physics behind 'sun-synchronous'", () => {
  it("the Earth's bulge turns a 98.6° orbit's plane about 0.986° a day, once a year, with the Sun", () => {
    const rate = nodalPrecessionDegPerDay(7_164, 98.57);
    expect(rate).toBeCloseTo(0.9856, 1);
  });
  it("an orbit tilted under 90° turns the other way", () => {
    expect(nodalPrecessionDegPerDay(7_714, 66.04)).toBeLessThan(0);
  });
  it("local solar time below a satellite follows its longitude", () => {
    const noonUtc = new Date("2026-11-13T12:00:00Z");
    expect(localSolarTime(0, noonUtc)).toBe("12:00");
    expect(localSolarTime(-157.5, noonUtc)).toBe("01:30");
    expect(localSolarTime(15, new Date("2026-11-13T23:30:00Z"))).toBe("00:30");
  });
});

describe("nodal precession with eccentricity", () => {
  it("grows by 1/(1 − e²)², and is unchanged for a circular orbit", () => {
    const circular = nodalPrecessionDegPerDay(7_000, 98);
    expect(nodalPrecessionDegPerDay(7_000, 98, 0)).toBe(circular);
    expect(nodalPrecessionDegPerDay(7_000, 98, 0.1)).toBeCloseTo(circular / 0.99 ** 2, 9);
  });
});
