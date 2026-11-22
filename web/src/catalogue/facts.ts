// What a catalogue card says about an orbit, from the elements alone: its period, its lowest and highest heights,
// what kind of orbit it is, and how far its elements' epoch is from the clock's time.

import { ageText, formatDate, formatTime } from "../lib/format";
import { MU_EARTH, R_EARTH } from "../lib/maths";

export interface OrbitFacts {
  periodMin: number;
  perigeeKm: number;
  apogeeKm: number;
  inclinationDeg: number;
  kind: string;
}

/** A sidereal day, minutes: an orbit this long keeps pace with the Earth's turning. */
const SIDEREAL_DAY_MIN = 1436.07;
/** Within this of a sidereal day, an orbit is synchronous. */
const SYNC_TOLERANCE_MIN = 10;
const GEOSTATIONARY_MAX_INCLINATION_DEG = 3;
const HIGHLY_ELLIPTICAL_ECCENTRICITY = 0.25;
const LOW_ORBIT_MAX_KM = 2000;

function kindOf(periodMin: number, e: number, inclinationDeg: number, apogeeKm: number): string {
  if (e >= HIGHLY_ELLIPTICAL_ECCENTRICITY) return "Highly elliptical orbit";
  if (Math.abs(periodMin - SIDEREAL_DAY_MIN) < SYNC_TOLERANCE_MIN) {
    return inclinationDeg < GEOSTATIONARY_MAX_INCLINATION_DEG ? "Geostationary orbit" : "Geosynchronous orbit";
  }
  if (apogeeKm <= LOW_ORBIT_MAX_KM) return "Low Earth orbit";
  return periodMin < SIDEREAL_DAY_MIN ? "Medium Earth orbit" : "High Earth orbit";
}

/** From mean motion (revolutions a day), eccentricity and inclination: two-body figures, to the kilometre. */
export function orbitFacts(meanMotion: number, eccentricity: number, inclinationDeg: number): OrbitFacts {
  const periodMin = 1440 / meanMotion;
  const radPerS = (2 * Math.PI * meanMotion) / 86_400;
  const a = Math.cbrt(MU_EARTH / (radPerS * radPerS));
  const perigeeKm = a * (1 - eccentricity) - R_EARTH;
  const apogeeKm = a * (1 + eccentricity) - R_EARTH;
  return { periodMin, perigeeKm, apogeeKm, inclinationDeg, kind: kindOf(periodMin, eccentricity, inclinationDeg, apogeeKm) };
}

/** "Elements of 22 Nov 2026, 02:00 UTC, 12.0 h before the clock's time". */
export function elementsWhen(epochMs: number, clock: Date): string {
  const epoch = new Date(epochMs);
  const days = (clock.getTime() - epochMs) / 86_400_000;
  const side = days >= 0 ? "before" : "after";
  return `Elements of ${formatDate(epoch)}, ${formatTime(epoch)} UTC, ${ageText(days)} ${side} the clock's time`;
}
