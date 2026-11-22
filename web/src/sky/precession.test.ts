import { describe, expect, it } from "vitest";
import { precessFromJ2000, precessionMatrix, toRaDec } from "./precession";
import { raDecToUnitVector } from "./stars";

const J2000_MS = Date.UTC(2000, 0, 1, 12);

describe("precession from J2000 to the mean equator and equinox of date", () => {
  it("changes nothing at J2000", () => {
    const m = precessionMatrix(J2000_MS);
    [1, 0, 0, 0, 1, 0, 0, 0, 1].forEach((v, i) => expect(m[i]).toBeCloseTo(v, 12));
  });

  it("matches Meeus's worked example (θ Persei to 2028 Nov 13.19 TD) within 2″", () => {
    // Astronomical Algorithms, example 21.b: J2000 (proper motion applied) 41.054063°, +49.227750° to 41.547214°,
    // +49.348483°. JD 2462088.69.
    const at = J2000_MS + (2462088.69 - 2451545.0) * 86_400_000;
    const [ra, dec] = toRaDec(precessFromJ2000(raDecToUnitVector(41.054063, 49.22775), at));
    expect(Math.abs(ra - 41.547214)).toBeLessThan(2 / 3600);
    expect(Math.abs(dec - 49.348483)).toBeLessThan(2 / 3600);
  });

  it("moves a star on the equator about 0.36° east in the 27 years to 2026", () => {
    const [ra] = toRaDec(precessFromJ2000(raDecToUnitVector(0, 0), Date.UTC(2026, 10, 22)));
    expect(ra).toBeGreaterThan(0.33);
    expect(ra).toBeLessThan(0.39);
  });

  it("keeps vectors unit length", () => {
    const v = precessFromJ2000(raDecToUnitVector(250, -40), Date.UTC(2050, 0, 1));
    expect(Math.hypot(...v)).toBeCloseTo(1, 12);
  });
});
