// The numbers on a satellite's card, computed live from its elements rather than copied from a brochure: how high
// it is, how fast it goes, how long one orbit takes, and whether its orbit keeps step with the Sun.

import { propagate } from "satellite.js";
import { subPoint, type Tracked } from "../satellites/orbit";

/** The Earth's second zonal harmonic: how much its equatorial bulge pulls an orbit's plane round. */
const J2 = 1.08263e-3;
/** J₂ is defined against the equatorial radius (WGS 84), not the mean one. */
const R_EQUATOR_KM = 6_378.137;
/** One turn a year, in step with the Sun: 360° / 365.2422 days. */
export const SUN_RATE_DEG_PER_DAY = 360 / 365.2422;
const MU_KM3_S2 = 398_600.4418;
const SSO_TOLERANCE_DEG_PER_DAY = 0.05;
const MIN_PER_DAY = 1_440;

export interface OrbitFacts {
  altitudeKm: number;
  speedKmS: number;
  periodMin: number;
  inclinationDeg: number;
  semiMajorKm: number;
  /** How fast the orbit's plane turns, degrees a day (positive = eastward, with the Sun). */
  precessionDegPerDay: number;
  sunSynchronous: boolean;
  lat: number;
  lon: number;
}

/** dΩ/dt = −(3/2) J₂ (R/a)² n cos i / (1 − e²)² (doc 03 §2); every satellite here is near circular, e < 0.01. */
export function nodalPrecessionDegPerDay(semiMajorKm: number, inclinationDeg: number, eccentricity = 0): number {
  const n = Math.sqrt(MU_KM3_S2 / semiMajorKm ** 3); // rad/s
  const rate = (-1.5 * J2 * (R_EQUATOR_KM / semiMajorKm) ** 2 * n * Math.cos((inclinationDeg * Math.PI) / 180)) /
    (1 - eccentricity ** 2) ** 2;
  return (rate * 86_400 * 180) / Math.PI;
}

/** Mean local solar time at a longitude: what a sundial below the satellite reads, to the minute. */
export function localSolarTime(lon: number, at: Date): string {
  const utcMin = at.getUTCHours() * 60 + at.getUTCMinutes() + at.getUTCSeconds() / 60;
  const local = (((utcMin + lon * 4) % MIN_PER_DAY) + MIN_PER_DAY) % MIN_PER_DAY;
  const m = Math.round(local) % MIN_PER_DAY;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export function orbitFacts(t: Tracked, at: Date): OrbitFacts | null {
  const p = subPoint(t, at);
  const pv = propagate(t.satrec, at);
  const v = pv && pv.velocity && typeof pv.velocity !== "boolean" ? pv.velocity : null;
  if (!p || !v) return null;
  const periodMin = (2 * Math.PI) / t.satrec.no;
  const semiMajorKm = Math.cbrt(MU_KM3_S2 * (periodMin * 60 / (2 * Math.PI)) ** 2);
  const inclinationDeg = (t.satrec.inclo * 180) / Math.PI;
  const precessionDegPerDay = nodalPrecessionDegPerDay(semiMajorKm, inclinationDeg, t.satrec.ecco);
  return {
    altitudeKm: p.heightKm,
    speedKmS: Math.hypot(v.x, v.y, v.z),
    periodMin,
    inclinationDeg,
    semiMajorKm,
    precessionDegPerDay,
    sunSynchronous: Math.abs(precessionDegPerDay - SUN_RATE_DEG_PER_DAY) < SSO_TOLERANCE_DEG_PER_DAY,
    lat: p.lat,
    lon: p.lon,
  };
}
