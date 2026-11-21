import { describe, expect, it } from "vitest";
import { framingLon, solarElevationDeg, subsolarPoint } from "./sun";

describe("the sun", () => {
  it("is overhead at the subsolar point and on the horizon 90 degrees away", () => {
    for (const iso of ["2026-11-13T12:52:00Z", "2026-06-21T06:00:00Z", "2027-03-20T18:30:00Z"]) {
      const at = new Date(iso);
      const sub = subsolarPoint(at);
      expect(solarElevationDeg(at, sub.lat, sub.lon)).toBeGreaterThan(89.5);
      expect(Math.abs(solarElevationDeg(at, 0, sub.lon + 90) - 0)).toBeLessThan(Math.abs(sub.lat) + 0.5);
    }
  });
  it("in mid-November the declination is about 18 degrees south", () => {
    expect(subsolarPoint(new Date("2026-11-13T12:00:00Z")).lat).toBeCloseTo(-18.1, 0);
  });
  it("the opening view moves toward the nearer day-night line, never more than the cap", () => {
    const at = new Date("2026-11-13T12:52:00Z");
    const sub = subsolarPoint(at).lon;
    const lon = framingLon(12.67, at);
    expect(Math.abs(lon - 12.67)).toBeLessThanOrEqual(45);
    const before = Math.min(Math.abs(12.67 - (sub + 90)), Math.abs(12.67 - (sub - 90)));
    const after = Math.min(Math.abs(lon - (sub + 90)), Math.abs(lon - (sub - 90)));
    expect(after).toBeLessThan(before);
  });
});
