// Precession from J2000 to the mean equator and equinox of a date (IAU 1976, Lieske 1979; Meeus, Astronomical
// Algorithms, ch. 21). Cesium turns its sky box with the TEME frame of the clock's date, so catalogue stars (J2000)
// are moved to the date before they are drawn, or they would sit about a third of a degree west of where they are.
// Nutation (under 20″) is left out: a star dot is wider than that.

import type { Vec3 } from "./stars";

const J2000_MS = Date.UTC(2000, 0, 1, 12);
const ARCSEC = Math.PI / 180 / 3600;

/** Row-major 3 × 3 rotation taking a J2000 vector to the mean equator and equinox of ``atMs``. */
export function precessionMatrix(atMs: number): number[] {
  const t = (atMs - J2000_MS) / (36_525 * 86_400_000);
  const zeta = (2306.2181 * t + 0.30188 * t * t + 0.017998 * t ** 3) * ARCSEC;
  const z = (2306.2181 * t + 1.09468 * t * t + 0.018203 * t ** 3) * ARCSEC;
  const theta = (2004.3109 * t - 0.42665 * t * t - 0.041833 * t ** 3) * ARCSEC;
  const [cz, sz, cZ, sZ, cT, sT] = [Math.cos(zeta), Math.sin(zeta), Math.cos(z), Math.sin(z), Math.cos(theta), Math.sin(theta)];
  // P = R3(−z) · R2(θ) · R3(−ζ)
  return [
    cZ * cT * cz - sZ * sz, -cZ * cT * sz - sZ * cz, -cZ * sT,
    sZ * cT * cz + cZ * sz, -sZ * cT * sz + cZ * cz, -sZ * sT,
    sT * cz, -sT * sz, cT,
  ];
}

export function applyMatrix(m: readonly number[], v: Vec3): Vec3 {
  return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
}

export const precessFromJ2000 = (v: Vec3, atMs: number): Vec3 => applyMatrix(precessionMatrix(atMs), v);

/** Right ascension (0–360°) and declination of a unit vector. */
export function toRaDec(v: Vec3): [number, number] {
  const ra = (Math.atan2(v[1], v[0]) * 180) / Math.PI;
  return [(ra + 360) % 360, (Math.asin(Math.max(-1, Math.min(1, v[2]))) * 180) / Math.PI];
}
