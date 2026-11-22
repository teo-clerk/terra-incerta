import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeObjects, type CatalogueRecords } from "../catalogue/decode";
import { solarElevationDeg } from "../satellites/sun";
import { findNextSatellitePass, hasVisibleInterval, isObserverDark, isSatelliteSunlit, lookAnglesAt, observerSolarElevation, passesWithin, solarPositionEci } from "./passes";

const file = JSON.parse(readFileSync(new URL("../../public/data/feeds/catalogue.json", import.meta.url), "utf8")) as { records: CatalogueRecords; true_at: string };
const AT = Date.parse(file.true_at);
const iss = decodeObjects(file.records, "catalogue").find((o) => o.norad === 25544)!.satrec!;
const ROME = { latDeg: 41.9, lonDeg: 12.5 };
const SECOND = 1000;

describe("passes over a place", () => {
  const passes = passesWithin({ satrec: iss, ...ROME, fromMs: AT, horizonHours: 24 });

  it("finds the ISS over Rome several times a day, each rising, peaking and setting in order", () => {
    expect(passes.length).toBeGreaterThanOrEqual(3);
    for (const p of passes) {
      expect(p.riseMs).toBeLessThanOrEqual(p.maxElevMs);
      expect(p.maxElevMs).toBeLessThanOrEqual(p.setMs);
      expect(p.setMs - p.riseMs).toBeLessThan(15 * 60 * SECOND);
    }
    for (let k = 1; k < passes.length; k++) expect(passes[k].riseMs).toBeGreaterThan(passes[k - 1].setMs);
  });

  it("puts rise and set at the minimum elevation, and the peak at the highest point of the pass", () => {
    for (const p of passes.filter((q) => q.riseMs > AT)) {
      expect(lookAnglesAt(iss, p.riseMs, ROME.latDeg, ROME.lonDeg)!.elevDeg).toBeCloseTo(10, 1);
      expect(lookAnglesAt(iss, p.setMs, ROME.latDeg, ROME.lonDeg)!.elevDeg).toBeCloseTo(10, 1);
      let highest = -90;
      for (let t = p.riseMs; t <= p.setMs; t += SECOND) highest = Math.max(highest, lookAnglesAt(iss, t, ROME.latDeg, ROME.lonDeg)!.elevDeg);
      expect(p.maxElevDeg).toBeGreaterThan(highest - 0.05);
      expect(p.maxElevDeg).toBeLessThan(highest + 0.05);
    }
  });

  it("keeps, when asked, only passes with a moment of the satellite sunlit over a dark place", () => {
    const seen = passesWithin({ satrec: iss, ...ROME, fromMs: AT, horizonHours: 72, requireVisible: true });
    for (const p of seen) {
      let any = false;
      for (let t = p.riseMs; t <= p.setMs && !any; t += SECOND) {
        const l = lookAnglesAt(iss, t, ROME.latDeg, ROME.lonDeg)!;
        any = isSatelliteSunlit(l.satEci, t) && isObserverDark(ROME.latDeg, ROME.lonDeg, t);
      }
      expect(any, new Date(p.riseMs).toISOString()).toBe(true);
    }
    expect(seen.length).toBeLessThanOrEqual(passesWithin({ satrec: iss, ...ROME, fromMs: AT, horizonHours: 72 }).length);
  });

  it("refuses a place off the Earth or a span it was not built for", () => {
    expect(findNextSatellitePass({ satrec: iss, latDeg: 91, lonDeg: 0, fromMs: AT })).toBeNull();
    expect(findNextSatellitePass({ satrec: iss, ...ROME, fromMs: AT, horizonHours: 0 })).toBeNull();
    expect(findNextSatellitePass({ satrec: iss, ...ROME, fromMs: AT, horizonHours: 100 })).toBeNull();
    expect(findNextSatellitePass({ satrec: iss, ...ROME, fromMs: AT, coarseStepSec: 0 })).toBeNull();
    expect(findNextSatellitePass({ satrec: iss, ...ROME, fromMs: AT, fineStepSec: 0 })).toBeNull();
  });
});

describe("sunlight and darkness", () => {
  it("agrees with the site's own Sun to a fraction of a degree", () => {
    for (const h of [0, 5, 11, 17, 23]) {
      const t = AT + h * 3_600_000;
      expect(Math.abs(observerSolarElevation(ROME.latDeg, ROME.lonDeg, t) - solarElevationDeg(new Date(t), ROME.latDeg, ROME.lonDeg))).toBeLessThan(0.3);
    }
  });

  it("lights a satellite on the Sun's side or beside the shadow, not inside it", () => {
    const sun = solarPositionEci(AT);
    const len = Math.hypot(sun.x, sun.y, sun.z);
    const toward = { x: (sun.x / len) * 7000, y: (sun.y / len) * 7000, z: (sun.z / len) * 7000 };
    const behind = { x: -toward.x, y: -toward.y, z: -toward.z };
    expect(isSatelliteSunlit(toward, AT)).toBe(true);
    expect(isSatelliteSunlit(behind, AT)).toBe(false);
    // Far behind but 7,000 km off the shadow's axis: in sunlight.
    const side = { x: -sun.y / len * 7000 + behind.x * 3, y: sun.x / len * 7000 + behind.y * 3, z: behind.z * 3 };
    expect(isSatelliteSunlit(side, AT)).toBe(true);
  });

  it("finds a moment when two conditions hold together even when neither end of the window has both", () => {
    // The satellite sunlit until 3.0 s (it enters the shadow), the place dark from 2.5 s: both for half a second. (The
    // search assumes each condition changes at most once in a 5 s window, as entering shadow and dusk do.)
    expect(hasVisibleInterval(0, 5000, (t) => [t <= 3000, t >= 2500])).toBe(true);
    expect(hasVisibleInterval(0, 5000, (t) => [t < 2000, t >= 2500])).toBe(false);
  });
});
