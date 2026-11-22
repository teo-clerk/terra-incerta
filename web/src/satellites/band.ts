// The uncertainty band (fusion phase 3, stage 4): where a curated satellite may really be, drawn along its own path as
// far ahead of and behind the dot as its measured error at its elements' age (uncertainty/ink.ts: a measured error is
// drawn as a band that long). SGP4's error grows mostly along the track, so the band lies along the orbit: positions
// a little before and after the clock's time, turned Earth-fixed with the clock's own sidereal angle, so the band is
// the orbit where it runs now, under the dot.

import { eciToEcf, gstime, propagate, type SatRec } from "satellite.js";
import { predictedErrorKm } from "../lib/maths";
import { uncertaintyInk } from "../uncertainty/ink";
import { elementAgeDays, type ErrorLaw, type Tracked } from "./orbit";

/** Points along a band: enough that one 2,000 km long still follows the orbit's curve. */
export const BAND_POINTS = 9;

export interface Xyz { x: number; y: number; z: number }

/** The band's half-length (km) for this satellite at ``at``, or null when no error model is known. */
export function bandHalfKm(law: ErrorLaw | null, t: Tracked, at: Date): number | null {
  if (!law) return null;
  return uncertaintyInk({ kind: "measured", errorKm: predictedErrorKm(law, Math.abs(elementAgeDays(t, at))) }).bandKm;
}

/** Earth-fixed points (m) along the orbit from ``errorKm`` behind the satellite to ``errorKm`` ahead of it, or null. */
export function bandPoints(satrec: SatRec, at: Date, errorKm: number, points = BAND_POINTS): Xyz[] | null {
  if (!(errorKm > 0) || !Number.isFinite(errorKm)) return null;
  const centre = propagate(satrec, at);
  const v = centre?.velocity;
  if (!v || typeof v === "boolean") return null;
  const speedKmS = Math.hypot(v.x, v.y, v.z);
  if (!(speedKmS > 0)) return null;
  const spanMs = (errorKm / speedKmS) * 1000;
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
