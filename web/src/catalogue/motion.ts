// Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/layers/satellites/motion.js
// Changes: TypeScript; satellite.js 7's null for "no state" handled; the Earth-fixed point is a plain {x, y, z}.
//
// Where a catalogue satellite is between full SGP4 runs: one SGP4 state (TEME position and velocity) with the two-body
// acceleration and its rate of change, reckoned forward or back as a cubic and turned Earth-fixed by the Greenwich
// sidereal angle. Over 30 s of clock time the reckoned point stays within metres of SGP4, so thousands of satellites
// can move every frame at the cost of one SGP4 run each per 30 s.

import { propagate, type SatRec } from "satellite.js";

/** The Earth's gravitational parameter, km³/s², as SGP4's WGS72 constants. */
const MU_KM3_S2 = 398600.8;

/** Numbers in one sample: its time (ms), then position (km), velocity (km/s), acceleration (km/s²), jerk (km/s³). */
export const ORBIT_SAMPLE_LENGTH = 13;

export interface Xyz {
  x: number;
  y: number;
  z: number;
}

/** One SGP4 state for reckoning, or null when SGP4 has none for that time (decayed, or numerically lost). */
export function sampleOrbit(satrec: SatRec, atMs: number): Float64Array | null {
  let state: ReturnType<typeof propagate>;
  try {
    state = propagate(satrec, new Date(atMs));
  } catch {
    return null;
  }
  const p = state?.position;
  const v = state?.velocity;
  if (!p || typeof p === "boolean" || !v || typeof v === "boolean") return null;
  const r = Math.hypot(p.x, p.y, p.z);
  if (!(r > 0) || !Number.isFinite(p.x + p.y + p.z + v.x + v.y + v.z)) return null;
  const k = -MU_KM3_S2 / (r * r * r);
  // d/dt of −μ r/|r|³ is −μ (v/|r|³ − 3 (r·v) r/|r|⁵).
  const radial = (3 * (p.x * v.x + p.y * v.y + p.z * v.z)) / (r * r);
  return Float64Array.of(
    atMs,
    p.x, p.y, p.z,
    v.x, v.y, v.z,
    k * p.x, k * p.y, k * p.z,
    k * (v.x - radial * p.x), k * (v.y - radial * p.y), k * (v.z - radial * p.z),
  );
}

/** The satellite's Earth-fixed point (m) at ``atMs``, reckoned from ``sample``; ``gmst`` is the Greenwich mean
 * sidereal angle at ``atMs`` (radians). It writes into ``out`` and returns it: this runs for every satellite every
 * frame, where a new object each time would load the garbage collector. */
export function reckonEarthFixed(sample: Float64Array, atMs: number, gmst: number, out: Xyz): Xyz {
  const dt = (atMs - sample[0]) / 1000;
  const half = 0.5 * dt * dt;
  const sixth = (half * dt) / 3;
  const x = sample[1] + sample[4] * dt + sample[7] * half + sample[10] * sixth;
  const y = sample[2] + sample[5] * dt + sample[8] * half + sample[11] * sixth;
  const z = sample[3] + sample[6] * dt + sample[9] * half + sample[12] * sixth;
  const cos = Math.cos(gmst);
  const sin = Math.sin(gmst);
  out.x = (x * cos + y * sin) * 1000;
  out.y = (-x * sin + y * cos) * 1000;
  out.z = z * 1000;
  return out;
}
