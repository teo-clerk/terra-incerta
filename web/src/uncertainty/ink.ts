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
