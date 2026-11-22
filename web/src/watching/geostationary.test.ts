import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { eyeLine, eyesOn, GEOSTATIONARY, lookAt, WELL_SEEN_DEG, wellSeen, type Eye } from "./geostationary";

const METEOSAT_12 = GEOSTATIONARY.find((s) => s.name === "Meteosat-12")!;
const eye = (elevationDeg: number, azimuthDeg = 180): Eye => ({ sat: METEOSAT_12, elevationDeg, zenithDeg: 90 - elevationDeg, azimuthDeg });

describe("how a geostationary satellite sees a place", () => {
  it("stands straight overhead at the point under it, seen straight down", () => {
    const v = lookAt(0, -75.2, -75.2);
    expect(v.elevationDeg).toBeCloseTo(90, 6);
    expect(v.zenithDeg).toBeCloseTo(0, 6);
  });

  it("is on the horizon about 81.3° of arc from the point under it (the radii's ratio)", () => {
    expect(lookAt(0, 81.3, 0).elevationDeg).toBeCloseTo(0, 0);
    expect(lookAt(0, 90, 0).elevationDeg).toBeLessThan(0);
  });

  it("from Rome, Meteosat-12 at 0° is 40° up to the south-south-west, seen 50° from straight down", () => {
    // cos γ = cos 41.9° cos 12.5° = 0.7267; elevation = atan2(0.7267 − 6371/42164, sin γ) = 40.0°;
    // azimuth = atan2(sin(−12.5°), −sin 41.9° cos 12.5°) = 198.4°.
    const v = lookAt(41.9, 12.5, 0);
    expect(v.elevationDeg).toBeCloseTo(40.0, 1);
    expect(v.zenithDeg).toBeCloseTo(50.0, 1);
    expect(v.azimuthDeg).toBeCloseTo(198.4, 1);
  });

  it("looks north from the southern hemisphere, and wraps longitudes across 180°", () => {
    // Sydney sees Himawari-9, 10.5° to its west, a little west of north (341.6°).
    expect(lookAt(-33.9, 151.2, 140.7).azimuthDeg).toBeCloseTo(341.6, 1);
    // Two places 20° apart across 180° see a satellite as two places 20° apart elsewhere do.
    expect(lookAt(10, 170, -170).elevationDeg).toBeCloseTo(lookAt(10, -10, 10).elevationDeg, 9);
    expect(lookAt(10, 170, -170).azimuthDeg).toBeCloseTo(lookAt(10, -10, 10).azimuthDeg, 9);
  });
});

describe("the geostationary satellites watching a place", () => {
  it("lists those above its horizon, highest first, with whether they see it well", () => {
    const rome = eyesOn(41.9, 12.5);
    expect(rome[0].sat.name).toBe("Meteosat-12");
    expect(rome.map((v) => v.sat.name)).toContain("Meteosat-9");
    expect(rome.every((v, i) => i === 0 || rome[i - 1].elevationDeg >= v.elevationDeg)).toBe(true);
    expect(rome.every((v) => v.elevationDeg > 0)).toBe(true);
    expect(rome.find((v) => v.sat.name === "Himawari-9")).toBeUndefined();
  });

  it("sees nothing well near the poles: everything there is under 10°", () => {
    const north = eyesOn(80, 0);
    expect(north.length).toBeGreaterThan(0);
    expect(north.every((v) => v.elevationDeg < WELL_SEEN_DEG)).toBe(true);
    expect(eyesOn(89.9, 0)).toHaveLength(0);
  });

  it("puts each satellite where its layer's row says it is", () => {
    const registry = JSON.parse(readFileSync(new URL("../../public/data/layers.json", import.meta.url), "utf8")) as { layers: { id: string; description: string }[] };
    for (const sat of GEOSTATIONARY) {
      const row = registry.layers.find((l) => l.id === sat.layer);
      expect(row, sat.layer).toBeDefined();
      const where = `${Math.abs(sat.lonDeg)}° ${sat.lonDeg < 0 ? "W" : sat.lonDeg > 0 ? "E" : ""}`.trim();
      expect(row!.description, sat.name).toContain(sat.lonDeg === 0 ? "above 0°" : where);
    }
  });
});

describe("a satellite's line in words", () => {
  it("gives where it stands, how slanted its view is, and the row that draws it", () => {
    expect(eyeLine({ sat: METEOSAT_12, ...lookAt(41.9, 12.5, 0) })).toBe(
      "Meteosat-12, above 0°: 40° up in the south-south-west, so it sees this place 50° off the vertical; every 10 minutes in Meteosat’s row for Europe and Africa.");
  });

  it("judges a view on the whole degrees it prints, so 9.6° reads as 10° and is used", () => {
    expect(wellSeen(eye(9.6))).toBe(true);
    expect(eyeLine(eye(9.6))).toContain("10° up in the south, so it sees");
    expect(wellSeen(eye(9.4))).toBe(false);
    expect(eyeLine(eye(9.4))).toBe("Meteosat-12, above 0°: only 9° up in the south, too slanted to use here.");
    expect(WELL_SEEN_DEG).toBe(10);
  });

  it("says straight overhead under the satellite, where a direction means nothing", () => {
    expect(eyeLine({ sat: METEOSAT_12, ...lookAt(0, 0, 0) })).toMatch(/^Meteosat-12, above 0°: straight overhead, so it sees this place 0° off the vertical;/);
  });
});
