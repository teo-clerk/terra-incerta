// One orbit as a ring: SGP4 positions over one period, from half a period before the clock's time to half after, so
// the seam sits opposite the object. They are kept in the inertial frame (TEME) with the node's secular drift taken
// out, so the drawn ring is turned, not recomputed, as time passes: by the node's drift since the ring's time and back
// by the Greenwich sidereal angle, the same angle the points are turned by (motion.ts), so an object stays on its ring.

import { sgp4, type SatRec } from "satellite.js";

const JD_UNIX_EPOCH = 2_440_587.5;
const DAY_MS = 86_400_000;
const MINUTES_PER_DAY = 1440;
const MAX_POINTS = 4096;
/** A circular orbit's points: one a degree, so a chord's middle is 0.004 % of the radius inside the orbit (0.3 km for
 * a low orbit, 1.6 km for a geostationary one). */
const CIRCULAR_POINTS = 360;

export interface OrbitRing {
  /** The clock's time the ring was made for (ms). */
  atMs: number;
  /** TEME positions (m), x y z after one another, with the node's drift since ``atMs`` taken out. */
  positions: Float64Array;
  /** The node's secular rate (radians per ms). */
  nodeRate: number;
}

/** Points for an orbit of this eccentricity: about one degree of arc a step at perigee, where it moves fastest. Always
 * even, so the middle point is the object at the ring's own time. */
export function ringPoints(eccentricity: number): number {
  const e = Math.min(Math.max(eccentricity, 0), 0.999);
  return Math.min(MAX_POINTS, 2 * Math.ceil((CIRCULAR_POINTS * Math.sqrt(1 + e)) / (1 - e) ** 1.5 / 2));
}

/** One period of the orbit around ``atMs``, or null when SGP4 has no state somewhere along it. */
export function orbitRing(satrec: SatRec, atMs: number, wanted = ringPoints(satrec.ecco)): OrbitRing | null {
  const points = 2 * Math.ceil(wanted / 2);
  const periodMs = ((2 * Math.PI) / satrec.no) * 60_000;
  const nodeRate = satrec.nodedot / 60_000;
  if (!(periodMs > 0) || !Number.isFinite(periodMs) || !Number.isFinite(nodeRate)) return null;
  const positions = new Float64Array(points * 3);
  for (let k = 0; k < points; k++) {
    const t = atMs + periodMs * (k / points - 0.5);
    let state: ReturnType<typeof sgp4>;
    try {
      state = sgp4(satrec, (t / DAY_MS + JD_UNIX_EPOCH - satrec.jdsatepoch) * MINUTES_PER_DAY);
    } catch {
      return null;
    }
    const p = state?.position;
    if (!p || typeof p === "boolean" || !Number.isFinite(p.x + p.y + p.z)) return null;
    // Back to the node's place at the ring's time.
    const a = -nodeRate * (t - atMs);
    const cos = Math.cos(a), sin = Math.sin(a);
    positions[3 * k] = (p.x * cos - p.y * sin) * 1000;
    positions[3 * k + 1] = (p.x * sin + p.y * cos) * 1000;
    positions[3 * k + 2] = p.z * 1000;
  }
  return { atMs, positions, nodeRate };
}

/** The turn about the Earth's axis (radians) that carries the ring to Earth-fixed at ``atMs``: the node's drift since
 * the ring's time, less ``gmst``, the Greenwich mean sidereal angle at ``atMs``. */
export function ringAngle(ring: OrbitRing, atMs: number, gmst: number): number {
  return ring.nodeRate * (atMs - ring.atMs) - gmst;
}
