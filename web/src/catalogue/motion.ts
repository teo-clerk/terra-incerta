// Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/layers/satellites/motion.js
// Changes: TypeScript; satellite.js 7's null for "no state" handled; the Earth-fixed point is a plain {x, y, z}; samples
// can be written into one shared buffer (sampleOrbitInto), and SGP4 is called with minutes since epoch, not a Date, so
// thousands of samples a frame allocate nothing of their own.
//
// Where a catalogue satellite is between full SGP4 runs: one SGP4 state (TEME position and velocity) with the two-body
// acceleration and its rate of change, reckoned forward or back as a cubic and turned Earth-fixed by the Greenwich
// sidereal angle. Over 30 s of clock time the reckoned point stays within metres of SGP4, so thousands of satellites
// can move every frame at the cost of one SGP4 run each per 30 s.

import { sgp4, type SatRec } from "satellite.js";

/** The Earth's gravitational parameter, km³/s², as SGP4's WGS72 constants. */
const MU_KM3_S2 = 398600.8;

/** Numbers in one sample: its time (ms), then position (km), velocity (km/s), acceleration (km/s²), jerk (km/s³). */
export const ORBIT_SAMPLE_LENGTH = 13;

export interface Xyz {
  x: number;
  y: number;
  z: number;
}

/** The Julian day of the Unix epoch, and minutes in a day: what satellite.js's propagate turns a Date into. */
const JD_UNIX_EPOCH = 2_440_587.5;
const DAY_MS = 86_400_000;
const MINUTES_PER_DAY = 1440;

/** One SGP4 state for reckoning, written at ``offset`` in ``out``; false when SGP4 has none for that time (decayed,
 * or numerically lost), and then ``out`` is left as it was. */
export function sampleOrbitInto(satrec: SatRec, atMs: number, out: Float64Array, offset: number): boolean {
  let state: ReturnType<typeof sgp4>;
  try {
    state = sgp4(satrec, (atMs / DAY_MS + JD_UNIX_EPOCH - satrec.jdsatepoch) * MINUTES_PER_DAY);
  } catch {
    return false;
  }
  const p = state?.position;
  const v = state?.velocity;
  if (!p || typeof p === "boolean" || !v || typeof v === "boolean") return false;
  const r = Math.hypot(p.x, p.y, p.z);
  if (!(r > 0) || !Number.isFinite(p.x + p.y + p.z + v.x + v.y + v.z)) return false;
  const k = -MU_KM3_S2 / (r * r * r);
  // d/dt of −μ r/|r|³ is −μ (v/|r|³ − 3 (r·v) r/|r|⁵).
  const radial = (3 * (p.x * v.x + p.y * v.y + p.z * v.z)) / (r * r);
  out[offset] = atMs;
  out[offset + 1] = p.x; out[offset + 2] = p.y; out[offset + 3] = p.z;
  out[offset + 4] = v.x; out[offset + 5] = v.y; out[offset + 6] = v.z;
  out[offset + 7] = k * p.x; out[offset + 8] = k * p.y; out[offset + 9] = k * p.z;
  out[offset + 10] = k * (v.x - radial * p.x); out[offset + 11] = k * (v.y - radial * p.y); out[offset + 12] = k * (v.z - radial * p.z);
  return true;
}

/** One SGP4 state for reckoning, or null when SGP4 has none for that time. */
export function sampleOrbit(satrec: SatRec, atMs: number): Float64Array | null {
  const out = new Float64Array(ORBIT_SAMPLE_LENGTH);
  return sampleOrbitInto(satrec, atMs, out, 0) ? out : null;
}

/** The satellite's Earth-fixed point (m) at ``atMs``, reckoned from the sample at ``offset`` in ``sample``; ``gmst``
 * is the Greenwich mean sidereal angle at ``atMs`` (radians). It writes into ``out`` and returns it: this runs for
 * every satellite every frame, where a new object each time would load the garbage collector. */
export function reckonEarthFixed(sample: Float64Array, atMs: number, gmst: number, out: Xyz, offset = 0): Xyz {
  const s = offset;
  const dt = (atMs - sample[s]) / 1000;
  const half = 0.5 * dt * dt;
  const sixth = (half * dt) / 3;
  const x = sample[s + 1] + sample[s + 4] * dt + sample[s + 7] * half + sample[s + 10] * sixth;
  const y = sample[s + 2] + sample[s + 5] * dt + sample[s + 8] * half + sample[s + 11] * sixth;
  const z = sample[s + 3] + sample[s + 6] * dt + sample[s + 9] * half + sample[s + 12] * sixth;
  const cos = Math.cos(gmst);
  const sin = Math.sin(gmst);
  out.x = (x * cos + y * sin) * 1000;
  out.y = (-x * sin + y * cos) * 1000;
  out.z = z * 1000;
  return out;
}
