// The uncertainty band (fusion phase 3, stage 4): where a curated satellite may really be, drawn along its own path as
// far ahead of and behind the dot as its measured error at its elements' age (uncertainty/ink.ts: a measured error is
// drawn as a band that long). SGP4's error grows mostly along the track, so the band lies along the orbit: positions
// a little before and after the clock's time, turned Earth-fixed with the clock's own sidereal angle, so the band is
// the orbit where it runs now, under the dot.

import { eciToEcf, gstime, propagate, type SatRec } from "satellite.js";
import { predictedErrorKm } from "../lib/maths";
import { uncertaintyInk } from "../uncertainty/ink";
import { elementAgeDays, type ErrorLaw, type Tracked } from "./orbit";

/** Points along a short band… */
export const BAND_POINTS = 9;
/** …and one every this much time along a longer one (450 km at 7.5 km/s: a chord lies 4 km inside a low orbit)… */
const BAND_STEP_MS = 60_000;
/** …up to this many (a quarter of a low orbit each way in steps of some 70 s: 5 km inside it, under a pixel at the
 * height from which a band that long is seen). */
const MAX_BAND_POINTS = 41;
/** Earth's gravitational parameter, km³/s² (WGS-72, as SGP4 uses). */
const MU_KM3_S2 = 398_600.8;
/** A band reaches at most a quarter of an orbit each way: an error larger than that says only "somewhere on this half
 * of the orbit", which is what is drawn. */
const MAX_SPAN_OF_PERIOD = 0.25;

export interface Xyz { x: number; y: number; z: number }

/** The band's half-length (km) for this satellite at ``at``, or null when no error model is known. */
export function bandHalfKm(law: ErrorLaw | null, t: Tracked, at: Date): number | null {
  if (!law) return null;
  return uncertaintyInk({ kind: "measured", errorKm: predictedErrorKm(law, Math.abs(elementAgeDays(t, at))) }).bandKm;
}

/** How far a band reaches each way at most, km: a quarter of the orbit's length (from its mean motion). */
export function bandReachKm(satrec: SatRec): number {
  const n = satrec.no / 60;
  const a = Math.cbrt(MU_KM3_S2 / (n * n));
  return MAX_SPAN_OF_PERIOD * 2 * Math.PI * a;
}

/** Earth-fixed points (m) along the orbit from ``errorKm`` behind the satellite to ``errorKm`` ahead of it (at most a
 * quarter of an orbit each way), or null. */
export function bandPoints(satrec: SatRec, at: Date, errorKm: number): Xyz[] | null {
  if (!(errorKm > 0) || !Number.isFinite(errorKm)) return null;
  const centre = propagate(satrec, at);
  const v = centre?.velocity;
  if (!v || typeof v === "boolean") return null;
  const speedKmS = Math.hypot(v.x, v.y, v.z);
  if (!(speedKmS > 0)) return null;
  const periodMs = ((2 * Math.PI) / satrec.no) * 60_000;
  const spanMs = Math.min((errorKm / speedKmS) * 1000, MAX_SPAN_OF_PERIOD * periodMs);
  // An odd count, so the middle point is the satellite.
  const points = Math.min(MAX_BAND_POINTS, Math.max(BAND_POINTS, 2 * Math.ceil(spanMs / BAND_STEP_MS) + 1));
  const gmst = gstime(at);
  const out: Xyz[] = [];
  for (let k = 0; k < points; k++) {
    const pv = propagate(satrec, new Date(at.getTime() + spanMs * ((2 * k) / (points - 1) - 1)));
    const p = pv?.position;
    if (!p || typeof p === "boolean") return null;
    const f = eciToEcf(p, gmst);
    out.push({ x: f.x * 1000, y: f.y * 1000, z: f.z * 1000 });
  }
  return out;
}
