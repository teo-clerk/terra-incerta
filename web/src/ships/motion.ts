// Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/layers/vessels/motion.js
// Changed: typed; a ship's own fixes only (GEV's one-move `motion` records and `vesselSpanAt` left out); before its
// first fix a ship is nowhere (GEV held it at that fix), since nothing is known of it then; `fixAtOrBefore` added for
// the age of what is drawn. Between two fixes along the great circle and never projected past the newest, as GEV has it.

/** One position report, in degrees, at its time (ms since the epoch). */
export interface Fix {
  atMs: number;
  lat: number;
  lon: number;
}

export interface LatLon {
  lat: number;
  lon: number;
}

const RAD = Math.PI / 180;

/** The index of the first fix after `tMs` (fixes sorted by time, `tMs` inside their span). */
function firstAfter(fixes: readonly Fix[], tMs: number): number {
  let low = 1;
  let high = fixes.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (fixes[mid].atMs <= tMs) low = mid + 1;
    else high = mid;
  }
  return low;
}

/** The newest fix at or before `tMs`, or null if there is none (fixes sorted by time). */
export function fixAtOrBefore(fixes: readonly Fix[], tMs: number): Fix | null {
  if (fixes.length === 0 || !(tMs >= fixes[0].atMs)) return null;
  const last = fixes[fixes.length - 1];
  if (tMs >= last.atMs) return last;
  return fixes[firstAfter(fixes, tMs) - 1];
}

/**
 * Where a ship is at time `tMs`: between the fixes around it along the great circle, held at the newest after it, and
 * nowhere before the first. Fixes are sorted by time.
 */
export function shipPositionAt(fixes: readonly Fix[], tMs: number): LatLon | null {
  if (fixes.length === 0 || !Number.isFinite(tMs) || tMs < fixes[0].atMs) return null;
  const last = fixes[fixes.length - 1];
  if (tMs >= last.atMs) return { lat: last.lat, lon: last.lon };
  const i = firstAfter(fixes, tMs);
  const a = fixes[i - 1];
  const b = fixes[i];
  if (tMs === a.atMs) return { lat: a.lat, lon: a.lon };
  return greatCircleAt(a.lat, a.lon, b.lat, b.lon, b.atMs > a.atMs ? (tMs - a.atMs) / (b.atMs - a.atMs) : 1);
}

/** The point `fraction` of the way from one position to another along the great circle. It runs for every drawn ship
 * as the clock plays, so it builds no arrays. */
export function greatCircleAt(lat1: number, lon1: number, lat2: number, lon2: number, fraction: number): LatLon {
  const phi1 = lat1 * RAD;
  const lambda1 = lon1 * RAD;
  const phi2 = lat2 * RAD;
  const lambda2 = lon2 * RAD;
  const cos1 = Math.cos(phi1);
  const cos2 = Math.cos(phi2);
  const x1 = cos1 * Math.cos(lambda1);
  const y1 = cos1 * Math.sin(lambda1);
  const z1 = Math.sin(phi1);
  const x2 = cos2 * Math.cos(lambda2);
  const y2 = cos2 * Math.sin(lambda2);
  const z2 = Math.sin(phi2);
  const dot = Math.min(1, Math.max(-1, x1 * x2 + y1 * y2 + z1 * z2));
  const angle = Math.acos(dot);
  if (angle < 1e-12) return { lat: lat2, lon: lon2 };
  const sinAngle = Math.sin(angle);
  const a = Math.sin((1 - fraction) * angle) / sinAngle;
  const b = Math.sin(fraction * angle) / sinAngle;
  const x = a * x1 + b * x2;
  const y = a * y1 + b * y2;
  const z = a * z1 + b * z2;
  return { lat: Math.atan2(z, Math.hypot(x, y)) / RAD, lon: Math.atan2(y, x) / RAD };
}
