// The geometry the flood extents need, apart from Cesium so it can be tested: which areas are near enough to fill and
// which fill to let go, whether a click is inside a mapped polygon, and how high an area is looked at from.

import type { Ring } from "./flood";

/** Fills are built, and shown, only while the camera is below this height. */
export const FILL_BELOW_M = 1_500_000;
/** At most this many areas keep their fill. */
export const MAX_FILLS = 8;
const REACH_FLOOR_M = 100_000;
const M_PER_DEG = 111_000;
const RAD = Math.PI / 180;
/** A view from a height shows about 1.15 times that height: a box under a 200th of it is some four pixels. */
const HEIGHTS_PER_SEEN_SPAN = 200;
const VIEW_PER_SPAN = 2.5;
/** Not so close that the close-up detail is asked of Esri (under 16 km), nor so high that no fill is built. */
const VIEW_MIN_M = 17_000;
const VIEW_MAX_M = 800_000;

/** An area is in reach when its centre is no farther from the camera than twice the camera's height and 100 km: about
 * what a view from that height can show, with room for a tilted one. */
export const inReach = (distanceM: number, heightM: number): boolean => distanceM <= 2 * heightM + REACH_FLOOR_M;

/** The next fill to build, the opened area's (``first``) before the nearest, and the one to let go to make room.
 * ``distances`` are from the camera to each area's centre, infinite for an area not to be filled now. */
export function nextFill(distances: ReadonlyMap<string, number>, built: readonly string[], heightM: number, first: string | null = null): { build: string; drop: string | null } | null {
  if (heightM >= FILL_BELOW_M) return null;
  const away = (id: string) => (id === first ? -1 : distances.get(id) ?? Number.POSITIVE_INFINITY);
  let build: string | null = null;
  for (const [id, d] of distances) if (!built.includes(id) && inReach(d, heightM) && (build === null || away(id) < away(build))) build = id;
  if (build === null) return null;
  if (built.length < MAX_FILLS) return { build, drop: null };
  const farthest = built.reduce((a, b) => (away(b) > away(a) ? b : a));
  return away(farthest) > away(build) ? { build, drop: farthest } : null;
}

/** Whether a ray eastwards from the point crosses the ring an odd number of times. */
function oddCrossings(ring: Ring, lon: number, lat: number): boolean {
  let odd = false;
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1], [bx, by] = ring[i];
    if ((ay > lat) !== (by > lat) && lon < ax + ((lat - ay) / (by - ay)) * (bx - ax)) odd = !odd;
  }
  return odd;
}

/** Even-odd over each polygon's rings: inside its outline and in none of its holes. */
export const insidePolygons = (lon: number, lat: number, polygons: readonly Ring[][]): boolean =>
  polygons.some((rings) => rings.reduce((inside, ring) => inside !== oddCrossings(ring, lon, lat), false));

export const inBox = (at: { lon: number; lat: number }, [w, s, e, n]: readonly number[]): boolean =>
  at.lon >= w && at.lon <= e && at.lat >= s && at.lat <= n;

/** The box's longer side. */
const spanM = ([w, s, e, n]: readonly number[]): number => Math.max((e - w) * Math.cos(((s + n) / 2) * RAD), n - s) * M_PER_DEG;

/** Whether an area is large enough on screen to be worth filling from this height. */
export const isSeen = (bbox: readonly number[], heightM: number): boolean => spanM(bbox) * HEIGHTS_PER_SEEN_SPAN >= heightM;

/** A few times the box's longer side. */
export const viewHeightM = (bbox: readonly number[]): number => Math.min(VIEW_MAX_M, Math.max(VIEW_MIN_M, spanM(bbox) * VIEW_PER_SPAN));
