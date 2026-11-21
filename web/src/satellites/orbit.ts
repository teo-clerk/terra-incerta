// An ephemeris, not an animation (doc 03): SGP4 from the cached OMM elements, the swath each instrument
// images, the element age gate (R3), and when a satellite next images a point.

import { degreesLat, degreesLong, eciToGeodetic, gstime, json2satrec, propagate, type SatRec } from "satellite.js";
import { predictedErrorKm, R_EARTH } from "../lib/maths";
import type { ErrorModel, Omm, SatelliteRecord } from "../lib/types";
import { solarElevationDeg } from "./sun";

export interface GroundPoint {
  lat: number;
  lon: number;
  heightKm: number;
}

export interface Tracked {
  record: SatelliteRecord;
  satrec: SatRec;
  epoch: Date;
}

export type Gate = { draw: true } | { draw: false; reason: string };
export type ErrorLaw = Pick<ErrorModel, "e0_km" | "growth_km_per_day" | "quad_e0_km" | "quad_c_km_per_day2">;

const DAY_MS = 86_400_000;
const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;

export function track(record: SatelliteRecord): Tracked | null {
  if (!record.omm || !record.epoch) return null;
  const satrec = json2satrec(record.omm as unknown as Parameters<typeof json2satrec>[0]);
  return { record, satrec, epoch: new Date(record.epoch) };
}

export const elementAgeDays = (t: Tracked, at: Date): number => (at.getTime() - t.epoch.getTime()) / DAY_MS;

/** True when the satellite is imaging but its elements are too old to place it: draw nothing for it at all. */
export function positionUnreliable(t: Tracked, at: Date): boolean {
  return t.record.draws_footprint && Math.abs(elementAgeDays(t, at)) > t.record.age_limit_days;
}

/** Whether a footprint may be drawn at ``at``: never for a satellite that is not imaging, never past t*. */
export function gate(t: Tracked, at: Date): Gate {
  const r = t.record;
  if (!r.draws_footprint) return { draw: false, reason: r.status === "ended" ? r.note || "operations ended" : `${r.status}: not imaging operationally` };
  const age = Math.abs(elementAgeDays(t, at));
  if (age > r.age_limit_days) {
    return { draw: false, reason: `elements are ${age.toFixed(1)} days from their epoch, beyond the ${r.age_limit_days.toFixed(1)}-day limit: where this satellite is drawn would be wrong by more than a tenth of its swath` };
  }
  return { draw: true };
}

export function subPoint(t: Tracked, at: Date): GroundPoint | null {
  const pv = propagate(t.satrec, at);
  if (!pv || !pv.position || typeof pv.position === "boolean") return null;
  const geo = eciToGeodetic(pv.position, gstime(at));
  return { lat: degreesLat(geo.latitude), lon: degreesLong(geo.longitude), heightKm: geo.height };
}

/** Initial great-circle bearing from a to b, degrees clockwise from north. */
export function bearing(a: GroundPoint, b: GroundPoint): number {
  const p1 = toRad(a.lat), p2 = toRad(b.lat), dl = toRad(b.lon - a.lon);
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/** The point at great-circle distance ``km`` along ``bearingDeg`` from ``p``. */
export function destination(p: GroundPoint, bearingDeg: number, km: number): GroundPoint {
  const d = km / R_EARTH, th = toRad(bearingDeg), p1 = toRad(p.lat), l1 = toRad(p.lon);
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(th));
  const l2 = l1 + Math.atan2(Math.sin(th) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return { lat: toDeg(p2), lon: ((toDeg(l2) + 540) % 360) - 180, heightKm: 0 };
}

/** Great-circle distance between two ground points, km. */
export function distanceKm(a: GroundPoint, b: GroundPoint): number {
  const p1 = toRad(a.lat), p2 = toRad(b.lat);
  const h = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(toRad(b.lon - a.lon) / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Ground range from nadir at incidence θ on a spherical Earth: R(θ − γ), sin γ = (R/a) sin θ (doc 03 §4). */
export function groundRangeKm(incidenceDeg: number, altitudeKm: number): number {
  const th = toRad(incidenceDeg);
  const gamma = Math.asin((R_EARTH / (R_EARTH + altitudeKm)) * Math.sin(th));
  return R_EARTH * (th - gamma);
}

/** Signed cross-track interval [near, far] the instrument images, km from the ground track (+ = right). */
export function swathInterval(record: SatelliteRecord, altitudeKm: number): [number, number] | null {
  const s = record.swath;
  if (s.kind === "track" || (s.kind === "nadir" && !s.width_km)) return null;
  if (s.kind === "side" && s.near_incidence_deg != null && s.far_incidence_deg != null) {
    const near = groundRangeKm(s.near_incidence_deg, altitudeKm), far = groundRangeKm(s.far_incidence_deg, altitudeKm);
    return s.look === "left" ? [-far, -near] : [near, far];
  }
  const half = (s.width_km ?? 0) / 2;
  return [-half, half];
}

export interface SwathSample { ms: number; left: GroundPoint; right: GroundPoint; centre: GroundPoint }

/** The two edges of the imaged strip at one instant (left = more negative cross-track offset), or null when the
 * instrument has no swath or SGP4 fails. */
export function swathEdgesAt(t: Tracked, at: Date): SwathSample | null {
  const a = subPoint(t, at), b = subPoint(t, new Date(at.getTime() + 1000));
  if (!a || !b) return null;
  const interval = swathInterval(t.record, a.heightKm);
  if (!interval) return null;
  const heading = bearing(a, b);
  const edge = (x: number) => destination(a, x >= 0 ? heading + 90 : heading - 90, Math.abs(x));
  const mid = (interval[0] + interval[1]) / 2;
  return { ms: at.getTime(), left: edge(interval[0]), right: edge(interval[1]), centre: edge(mid) };
}

/** The swath polygon over [start, end]: left edge forwards, right edge backwards. */
export function footprint(t: Tracked, start: Date, end: Date, stepS = 20): GroundPoint[] {
  const left: GroundPoint[] = [], right: GroundPoint[] = [];
  for (let ms = start.getTime(); ms <= end.getTime(); ms += stepS * 1000) {
    const a = subPoint(t, new Date(ms)), b = subPoint(t, new Date(ms + 1000));
    if (!a || !b) continue;
    const interval = swathInterval(t.record, a.heightKm);
    if (!interval) return [];
    const heading = bearing(a, b);
    const edge = (x: number) => destination(a, x >= 0 ? heading + 90 : heading - 90, Math.abs(x));
    left.push(edge(interval[0]));
    right.push(edge(interval[1]));
  }
  return [...left, ...right.reverse()];
}

/** Signed cross-track offset of a point from the ground track at one instant (+ = right of track), km. */
export function crossTrackKm(t: Tracked, at: Date, p: GroundPoint): { offset: number; along: number; height: number } | null {
  const a = subPoint(t, at), b = subPoint(t, new Date(at.getTime() + 1000));
  if (!a || !b) return null;
  const d = distanceKm(a, p) / R_EARTH;
  const rel = toRad(bearing(a, p) - bearing(a, b));
  const xt = Math.asin(Math.sin(d) * Math.sin(rel)) * R_EARTH;
  const at_ = Math.acos(Math.min(1, Math.max(-1, Math.cos(d) / Math.cos(xt / R_EARTH)))) * R_EARTH * Math.sign(Math.cos(rel));
  return { offset: xt, along: at_, height: a.heightKm };
}

export interface Pass {
  start: Date;
  satellite: string;
  norad: number;
  ageDays: number;
  /** Signed cross-track offset of the point at closest approach, km (+ = right of track). */
  offsetKm: number;
  /** The point lies within the predicted orbit error of the swath edge: the image may miss it. */
  edgeUncertain: boolean;
}

/** Below this solar elevation an optical scene of the point is not acquired (night or deep twilight). */
export const MIN_SUN_ELEVATION_DEG = 5;
/** A genuine abeam crossing changes the along-track distance by a few hundred km per step; the antipodal sign
 * flip changes it by about half the Earth's circumference. */
const MAX_CROSSING_JUMP_KM = 2_000;
const BISECTION_STEPS = 18;

/** The instant between ``loMs`` and ``hiMs`` at which ``p`` is abeam (along-track distance zero), by bisection. */
function abeamInstant(t: Tracked, p: GroundPoint, loMs: number, hiMs: number): Date {
  let lo = loMs;
  let hi = hiMs;
  for (let i = 0; i < BISECTION_STEPS; i++) {
    const mid = (lo + hi) / 2;
    const x = crossTrackKm(t, new Date(mid), p);
    if (!x) break;
    if (x.along > 0) lo = mid;
    else hi = mid;
  }
  return new Date((lo + hi) / 2);
}

/** Upper bound on how fast the along-track distance to a point can shrink: ground speed plus the Earth's rotation
 * and the curvature of the track, with margin. */
const V_MAX_KM_S = 8.5;
const SKIP_MARGIN_S = 45;
const MAX_STEP_S = 1_800;

/** How far ahead the search may jump without stepping over an abeam crossing. While the point is ahead
 * (along > 0) the crossing is at least along / v away; once passed, the along-track coordinate must first run
 * out to the antipode, where it flips sign, before it can come back. */
export function safeStepS(alongKm: number, coarseStepS: number): number {
  const reach = alongKm > 0 ? alongKm : Math.PI * R_EARTH - Math.abs(alongKm);
  return Math.min(MAX_STEP_S, Math.max(coarseStepS, reach / V_MAX_KM_S - SKIP_MARGIN_S));
}

/** The next time each drawable satellite images ``p`` within ``hours``, honouring the age gate and, for optical
 * instruments, daylight (a Sentinel-2 overflight at night is a pass, not an image). The time is the closest
 * approach; with an error model, a point closer to the swath edge than the predicted error is flagged. */
export function nextPasses(sats: Tracked[], p: GroundPoint, from: Date, hours = 72,
  errorLaw?: ErrorLaw | null, coarseStepS = 30, adaptive = true): Pass[] {
  const out: Pass[] = [];
  const stopMs = from.getTime() + hours * 3_600_000;
  for (const t of sats) {
    let prev: { ms: number; along: number } | null = null;
    let step = coarseStepS;
    for (let ms = from.getTime(); ms < stopMs; ms += step * 1000) {
      if (!gate(t, new Date(ms)).draw) break;
      const x = crossTrackKm(t, new Date(ms), p);
      if (!x) break;
      step = adaptive ? safeStepS(x.along, coarseStepS) : coarseStepS;
      const crossed = prev !== null && prev.along > 0 && x.along <= 0 && prev.along - x.along < MAX_CROSSING_JUMP_KM;
      if (crossed && prev) {
        const at = abeamInstant(t, p, prev.ms, ms);
        const c = crossTrackKm(t, at, p);
        const interval = c ? swathInterval(t.record, c.height) : null;
        if (!c || !interval) break;
        const inside = c.offset >= interval[0] && c.offset <= interval[1];
        const lit = !t.record.swath.daylight_only || solarElevationDeg(at, p.lat, p.lon) >= MIN_SUN_ELEVATION_DEG;
        if (inside && lit) {
          const ageDays = elementAgeDays(t, at);
          const errorKm = errorLaw ? predictedErrorKm(errorLaw, Math.abs(ageDays)) : 0;
          const edgeKm = Math.min(c.offset - interval[0], interval[1] - c.offset);
          out.push({ start: at, satellite: t.record.name, norad: t.record.norad, ageDays, offsetKm: c.offset, edgeUncertain: edgeKm < errorKm });
          break;
        }
      }
      prev = { ms, along: x.along };
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}

export type { Omm };
