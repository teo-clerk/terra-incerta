// Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/data/satellitePass.js
// Its scan pattern comes, as its own header says, from skylight (MIT), shared/src/celestial.ts nextISSPass.
// Changes: TypeScript, with the inputs typed (and still checked at run time, as the original does); the
// directions at set and at the peak added; passesWithin (every pass in a span) added; named constants. The method is
// unchanged.
//
// When a satellite next passes over a place, and whether it can be seen with the eye: look angles from SGP4, a coarse
// scan for the first moment above the minimum elevation, rise and set bisected to under a second, the peak refined
// with a parabola through the samples around it, and "visible" meaning that at some moment of the pass the satellite
// is sunlit (outside a cylindrical Earth shadow, the Sun from the USNO low-precision formula) while the place is dark
// (the Sun at least 6° below its horizon).

import { ecfToLookAngles, eciToEcf, gstime, propagate, type EciVec3, type Kilometer, type SatRec } from "satellite.js";

const R2D = 180 / Math.PI;
const D2R = Math.PI / 180;
const EARTH_RADIUS_KM = 6371.0;
const AU_KM = 149_597_870.7;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const JD_UNIX_EPOCH = 2_440_587.5;
const JD_J2000 = 2_451_545.0;
/** Bisection steps for a rise or set: 10 halve a 20 s bracket to 0.02 s. */
const BISECT_STEPS = 10;
/** The visible-interval search's windows and its tolerance on a boundary, ms. */
const VISIBLE_WINDOW_MS = 5000;
const VISIBLE_TOLERANCE_MS = 20;
/** The longest search asked for. */
const MAX_HORIZON_H = 72;

export interface Look {
  elevDeg: number;
  azDeg: number;
  /** TEME position, km. */
  satEci: EciVec3<Kilometer>;
}

/** The place's look angles to the satellite at ``dateMs``, or null when SGP4 has no state then. */
export function lookAnglesAt(satrec: SatRec, dateMs: number, latDeg: number, lonDeg: number): Look | null {
  const date = new Date(dateMs);
  let pv: ReturnType<typeof propagate>;
  try {
    pv = propagate(satrec, date);
  } catch {
    return null;
  }
  const pos = pv?.position;
  if (!pos || typeof pos === "boolean" || ![pos.x, pos.y, pos.z].every(Number.isFinite)) return null;
  const look = ecfToLookAngles({ latitude: latDeg * D2R, longitude: lonDeg * D2R, height: 0 }, eciToEcf(pos, gstime(date)));
  return { elevDeg: look.elevation * R2D, azDeg: (((look.azimuth * R2D) % 360) + 360) % 360, satEci: pos };
}

/** The Sun in geocentric equatorial coordinates (km, and its right ascension and declination), from the USNO
 * low-precision formula: within about an arcminute for centuries either side of 2000. */
export function solarPositionEci(dateMs: number): { x: number; y: number; z: number; raDeg: number; decDeg: number } {
  const d = dateMs / DAY_MS + JD_UNIX_EPOCH - JD_J2000;
  const g = ((((357.529 + 0.98560028 * d) % 360) + 360) % 360) * D2R;
  const q = (((280.459 + 0.98564736 * d) % 360) + 360) % 360;
  const l = ((((q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) % 360) + 360) % 360) * D2R;
  const e = (23.439 - 0.00000036 * d) * D2R;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
  const dec = Math.asin(Math.sin(e) * Math.sin(l));
  return {
    x: AU_KM * Math.cos(dec) * Math.cos(ra),
    y: AU_KM * Math.cos(dec) * Math.sin(ra),
    z: AU_KM * Math.sin(dec),
    raDeg: (((ra * R2D) % 360) + 360) % 360,
    decDeg: dec * R2D,
  };
}

/** Whether a satellite at ``satEci`` (km) is in sunlight: on the Sun's side, or outside the Earth's shadow cylinder. */
export function isSatelliteSunlit(satEci: { x: number; y: number; z: number }, dateMs: number): boolean {
  const sun = solarPositionEci(dateMs);
  const len = Math.hypot(sun.x, sun.y, sun.z);
  const sx = sun.x / len, sy = sun.y / len, sz = sun.z / len;
  const proj = satEci.x * sx + satEci.y * sy + satEci.z * sz;
  if (proj > 0) return true;
  return Math.hypot(satEci.x - proj * sx, satEci.y - proj * sy, satEci.z - proj * sz) > EARTH_RADIUS_KM;
}

/** The Sun's elevation above the place's horizon, degrees. */
export function observerSolarElevation(latDeg: number, lonDeg: number, dateMs: number): number {
  const sun = solarPositionEci(dateMs);
  const gmstDeg = (((gstime(new Date(dateMs)) * R2D) % 360) + 360) % 360;
  const h = ((((gmstDeg + lonDeg - sun.raDeg) % 360) + 360) % 360) * D2R;
  const phi = latDeg * D2R;
  const dec = sun.decDeg * D2R;
  const sinElev = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(h);
  return Math.asin(Math.max(-1, Math.min(1, sinElev))) * R2D;
}

/** Whether the place's sky is dark enough to see a satellite: the Sun at or below ``maxSunElevDeg`` (civil dusk). */
export function isObserverDark(latDeg: number, lonDeg: number, dateMs: number, maxSunElevDeg = -6): boolean {
  return observerSolarElevation(latDeg, lonDeg, dateMs) <= maxSunElevDeg;
}

/** The moment the elevation crosses ``minElevDeg`` inside [tLow, tHigh] (one crossing assumed). */
function bisectBoundary(satrec: SatRec, latDeg: number, lonDeg: number, tLow: number, tHigh: number, minElevDeg: number, rising: boolean): number {
  let low = tLow, high = tHigh;
  for (let i = 0; i < BISECT_STEPS; i++) {
    const mid = (low + high) / 2;
    const above = (lookAnglesAt(satrec, mid, latDeg, lonDeg)?.elevDeg ?? -90) >= minElevDeg;
    if (above === rising) high = mid; else low = mid;
  }
  return rising ? Math.ceil(high) : Math.floor(low);
}

export interface Pass {
  riseMs: number;
  setMs: number;
  maxElevDeg: number;
  maxElevMs: number;
  riseAzDeg: number;
  setAzDeg: number;
  maxAzDeg: number;
  /** Some moment of the pass has the satellite sunlit while the place is dark. */
  visible: boolean;
  /** At the peak. */
  sunlit: boolean;
  observerDark: boolean;
}

export interface PassSearch {
  satrec: SatRec;
  latDeg: number;
  lonDeg: number;
  fromMs: number;
  minElevDeg?: number;
  horizonHours?: number;
  coarseStepSec?: number;
  fineStepSec?: number;
  /** Skip passes with no visible moment. */
  requireVisible?: boolean;
  maxSunElevDeg?: number;
}

/** Whether, between ``start`` and ``end``, both conditions hold at once at some moment: each 5 s window is cut where
 * either condition changes (bisected to 20 ms) and every piece is tried at its middle. */
export function hasVisibleInterval(start: number, end: number, conditionsAt: (t: number) => [boolean, boolean]): boolean {
  const visible = (s: [boolean, boolean]) => s[0] && s[1];
  for (let left = start; left < end; left += VISIBLE_WINDOW_MS) {
    const right = Math.min(end, left + VISIBLE_WINDOW_MS);
    const a = conditionsAt(left);
    const b = conditionsAt(right);
    if (visible(a) || visible(b)) return true;
    const cuts = [left, right];
    for (let c = 0; c < 2; c++) {
      if (a[c] === b[c]) continue;
      let low = left, high = right;
      while (high - low > VISIBLE_TOLERANCE_MS) {
        const mid = (low + high) / 2;
        if (conditionsAt(mid)[c] === a[c]) low = mid; else high = mid;
      }
      cuts.push((low + high) / 2);
    }
    cuts.sort((x, y) => x - y);
    for (let i = 1; i < cuts.length; i++) if (visible(conditionsAt((cuts[i - 1] + cuts[i]) / 2))) return true;
  }
  return false;
}

/** The parabola's vertex through three equally spaced samples around the highest, when it is a peak. */
function refinePeak(left: number | null, top: number, right: number | null, topMs: number, stepMs: number, riseMs: number, setMs: number): { ms: number; elevDeg: number } {
  if (left === null || right === null || !(left - 2 * top + right < 0)) return { ms: topMs, elevDeg: top };
  const curve = left - 2 * top + right;
  const shift = ((left - right) / (2 * curve)) * stepMs;
  if (Math.abs(shift) >= stepMs) return { ms: topMs, elevDeg: top };
  return { ms: Math.max(riseMs, Math.min(setMs, Math.round(topMs + shift))), elevDeg: Math.min(90, top - (left - right) ** 2 / (8 * curve)) };
}

/** The next pass above ``minElevDeg`` within ``horizonHours`` of ``fromMs`` (a pass already under way counts, from
 * ``fromMs``), or null. */
export function findNextSatellitePass({
  satrec, latDeg, lonDeg, fromMs, minElevDeg = 10, horizonHours = 24, coarseStepSec = 20, fineStepSec = 5,
  requireVisible = false, maxSunElevDeg = -6,
}: PassSearch): Pass | null {
  if (![latDeg, lonDeg, fromMs, minElevDeg, horizonHours, coarseStepSec, fineStepSec, maxSunElevDeg].every(Number.isFinite)
    || Math.abs(latDeg) > 90 || Math.abs(lonDeg) > 180 || minElevDeg < 0 || minElevDeg > 90 || horizonHours <= 0
    || horizonHours > MAX_HORIZON_H || coarseStepSec < 1 || coarseStepSec > 120 || fineStepSec < 0.1 || fineStepSec > 60) return null;
  const horizonMs = fromMs + horizonHours * HOUR_MS;
  const coarseMs = coarseStepSec * 1000;
  const fineMs = Math.max(1000, fineStepSec * 1000);
  const look = (t: number) => lookAnglesAt(satrec, t, latDeg, lonDeg);
  const visibleAt = (t: number, l: Look | null) => Boolean(l && isSatelliteSunlit(l.satEci, t)) && isObserverDark(latDeg, lonDeg, t, maxSunElevDeg);
  let cursor = fromMs;
  while (cursor <= horizonMs) {
    let tPrev = cursor;
    let tHit: number | null = null;
    const startElev = look(cursor)?.elevDeg ?? -90;
    if (startElev >= minElevDeg) tHit = cursor;
    else {
      for (let t = cursor + coarseMs; t <= horizonMs; t += coarseMs) {
        if ((look(t)?.elevDeg ?? -90) >= minElevDeg) { tHit = t; break; }
        tPrev = t;
      }
    }
    if (tHit === null) return null;
    const riseMs = tHit === cursor && startElev >= minElevDeg ? cursor : bisectBoundary(satrec, latDeg, lonDeg, tPrev, tHit, minElevDeg, true);
    // Through the pass in fine steps: the highest sample and its neighbours, any visible moment, and the set.
    let t = riseMs, stepPrev = riseMs, setMs: number | null = null;
    let top = -90, topMs = riseMs;
    let left: number | null = null, right: number | null = null, prevElev: number | null = null, peakStepMs = fineMs;
    let seen = visibleAt(riseMs, look(riseMs));
    while (t <= horizonMs) {
      const l = look(t);
      const elev = l ? l.elevDeg : -90;
      if (!seen && elev >= minElevDeg && visibleAt(t, l)) seen = true;
      if (elev < minElevDeg && t > riseMs) {
        if (right === null && t > topMs) { right = elev; peakStepMs = t - topMs; }
        setMs = bisectBoundary(satrec, latDeg, lonDeg, stepPrev, t, minElevDeg, false);
        break;
      }
      if (elev > top) { top = elev; topMs = t; left = prevElev; right = null; }
      else if (right === null && t > topMs) { right = elev; peakStepMs = t - topMs; }
      prevElev = elev;
      stepPrev = t;
      t += fineMs;
    }
    const end = setMs ?? Math.min(horizonMs, t);
    const peak = refinePeak(left, top, right, topMs, peakStepMs, riseMs, end);
    const peakLook = look(peak.ms);
    if (!seen) seen = visibleAt(peak.ms, peakLook) || visibleAt(end, look(end));
    if (!seen) seen = hasVisibleInterval(riseMs, end, (s) => { const l = look(s); return [Boolean(l && isSatelliteSunlit(l.satEci, s)), isObserverDark(latDeg, lonDeg, s, maxSunElevDeg)]; });
    if (requireVisible && !seen) { cursor = Math.max(end + 1000, cursor + coarseMs); continue; }
    return {
      riseMs, setMs: end, maxElevDeg: peak.elevDeg, maxElevMs: peak.ms,
      riseAzDeg: look(riseMs)?.azDeg ?? 0, setAzDeg: look(end)?.azDeg ?? 0, maxAzDeg: peakLook?.azDeg ?? 0,
      visible: seen,
      sunlit: peakLook ? isSatelliteSunlit(peakLook.satEci, peak.ms) : false,
      observerDark: isObserverDark(latDeg, lonDeg, peak.ms, maxSunElevDeg),
    };
  }
  return null;
}

/** Every pass in the span (each search starting a second after the last set). */
export function passesWithin(search: PassSearch): Pass[] {
  const out: Pass[] = [];
  const stopMs = search.fromMs + (search.horizonHours ?? 24) * HOUR_MS;
  let from = search.fromMs;
  while (from < stopMs) {
    const p = findNextSatellitePass({ ...search, fromMs: from, horizonHours: (stopMs - from) / HOUR_MS });
    if (!p) break;
    out.push(p);
    from = p.setMs + 1000;
  }
  return out;
}
