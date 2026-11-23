// One rule for how uncertainty is drawn, shared by every family (phase 3 of the fusion onwards): a measured error is
// drawn as a band that long; a position whose error is not measured fades as its data ages, either side of the data's
// time, and is not drawn at all past 14 days. Cyclone cones and the still picture of aircraft use the same rule.

export type Uncertainty =
  | { kind: "measured"; errorKm: number }
  | { kind: "unmeasured"; ageDays: number };

export interface Ink {
  draw: boolean;
  alpha: number;
  /** The band's half-length either side of the point, km; null when the error is not measured. */
  bandKm: number | null;
}

/** Past this an unmeasured position is not drawn (the curated satellites' age gate uses the same span). */
export const MAX_UNMEASURED_AGE_DAYS = 14;
/** Data this fresh draws at full strength… */
const FULL_UNTIL_DAYS = 2;
/** …fading to this at the limit. */
const FADED_ALPHA = 0.35;

const HIDDEN: Ink = { draw: false, alpha: 0, bandKm: null };

export function uncertaintyInk(u: Uncertainty): Ink {
  if (u.kind === "measured") return Number.isFinite(u.errorKm) ? { draw: true, alpha: 1, bandKm: u.errorKm } : HIDDEN;
  const age = Math.abs(u.ageDays);
  if (!Number.isFinite(age) || age > MAX_UNMEASURED_AGE_DAYS) return HIDDEN;
  const t = Math.max(0, (age - FULL_UNTIL_DAYS) / (MAX_UNMEASURED_AGE_DAYS - FULL_UNTIL_DAYS));
  return { draw: true, alpha: 1 - t * (1 - FADED_ALPHA), bandKm: null };
}

/** A moving thing's last report (a ship, an aircraft; phase 7): drawn at full strength for the first tenth of its
 * limit, fading to the same faded strength at the limit and not drawn past it; its reach is how far it could have gone
 * since at its reported speed (null when no speed is believed). A report from the future is not drawn. */
export interface MovingReport {
  ageMs: number;
  speedMps: number | null;
  limitMs: number;
}
export interface MovingInk {
  draw: boolean;
  alpha: number;
  reachKm: number | null;
}
const MOVING_FULL_FRACTION = 0.1;
const NOT_DRAWN: MovingInk = { draw: false, alpha: 0, reachKm: null };

export function movingInk({ ageMs, speedMps, limitMs }: MovingReport): MovingInk {
  if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > limitMs) return NOT_DRAWN;
  const t = Math.max(0, (ageMs / limitMs - MOVING_FULL_FRACTION) / (1 - MOVING_FULL_FRACTION));
  return { draw: true, alpha: 1 - t * (1 - FADED_ALPHA), reachKm: speedMps === null ? null : (speedMps * ageMs) / 1e6 };
}
