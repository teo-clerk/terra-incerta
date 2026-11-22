// The wind's particles (fusion phase 5, stage 3): each carried downwind every frame, its last few places kept on the
// Earth (not on the screen), so its trail stays on the ground as the camera moves and fades from its newest point
// back. A pool of typed arrays, stepped in place: at thousands of particles a frame, one object per particle would
// be garbage each frame pays for. A particle is born where the layer's spawn finds ground on screen, lives a second
// or two, and is let go where it leaves the view or nears a pole.

import { advance } from "./field";
import type { WindField } from "./model";
import { project, toEcef, WGS84_A, type ScreenView } from "./project";

/** At most this many, whatever the canvas (the frame gate's count). */
export const PARTICLE_CAP = 3000;
const MIN_PARTICLES = 150;
/** One particle for this many CSS pixels of the Earth's disc on screen. */
const DENSITY_PX2 = 250;
/** Points in a trail, one every ``TRAIL_STEP_MS``. */
export const TRAIL = 10;
const TRAIL_STEP_MS = 50;
const LIFE_MIN_MS = 1500;
const LIFE_SPAN_MS = 2000;
/** On screen, a 10 m/s wind moves this many CSS pixels a second, at any height. */
const PX_PER_S_AT_10 = 45;
/** Trails are drawn in three inks: under 5 m/s (18 km/h), under 10 m/s (36 km/h), and faster. */
export const SPEED_EDGES = [5, 10] as const;
/** A longer step on screen is a jump (across the date line or the canvas), never drawn. */
const MAX_SEGMENT_PX = 120;

export interface Pool {
  readonly cap: number;
  /** The particles in use, from the first. */
  active: number;
  lon: Float64Array;
  lat: Float64Array;
  /** m/s, where each last moved. */
  speed: Float32Array;
  age: Float32Array;
  life: Float32Array;
  sinceStep: Float32Array;
  /** Points in each trail; 0 for a particle not alive. */
  len: Uint8Array;
  /** Each trail's newest point, in its ring of ``TRAIL``. */
  head: Uint8Array;
  /** Earth-fixed metres: particle ``i``'s point ``k`` is at ``(i * TRAIL + k) * 3``. */
  trail: Float64Array;
}

export function makePool(cap: number): Pool {
  return {
    cap, active: cap, lon: new Float64Array(cap), lat: new Float64Array(cap), speed: new Float32Array(cap),
    age: new Float32Array(cap), life: new Float32Array(cap), sinceStep: new Float32Array(cap),
    len: new Uint8Array(cap), head: new Uint8Array(cap), trail: new Float64Array(cap * TRAIL * 3),
  };
}

/** How many particles for the Earth's disc on a canvas of ``cssW`` x ``cssH`` seen from ``distanceM`` (from the
 * Earth's centre) with a vertical field of view ``fovy`` (radians). */
export function particleCount(cssW: number, cssH: number, distanceM: number, fovy: number): number {
  const focal = cssH / 2 / Math.tan(fovy / 2);
  const radius = focal * Math.tan(Math.asin(Math.min(1, WGS84_A / distanceM)));
  const area = Math.min(cssW * cssH, Math.PI * radius * radius);
  return Math.max(MIN_PARTICLES, Math.min(PARTICLE_CAP, Math.round(area / DENSITY_PX2)));
}

/** The wind's seconds that ``dtMs`` of the page's time stands for, at ``metresPerPixel`` (CSS pixels). */
export const windSeconds = (metresPerPixel: number, dtMs: number): number => (PX_PER_S_AT_10 * metresPerPixel * dtMs) / 10 / 1000;

const moved = new Float64Array(3);

function place(pool: Pool, i: number, push: boolean): void {
  if (push) {
    pool.head[i] = pool.len[i] === 0 ? 0 : (pool.head[i] + 1) % TRAIL;
    pool.len[i] = Math.min(TRAIL, pool.len[i] + 1);
  }
  toEcef(pool.lon[i], pool.lat[i], pool.trail, (i * TRAIL + pool.head[i]) * 3);
}

/** One frame: each particle in use is carried ``seconds`` of the wind's time (``dtMs`` of the page's), or born again
 * where ``spawn`` finds ground (it writes lon, lat into its argument; false: none found this frame). */
export function stepPool(pool: Pool, field: WindField, seconds: number, dtMs: number, spawn: (out: Float64Array) => boolean,
  rand: () => number): void {
  pool.len.fill(0, pool.active);
  for (let i = 0; i < pool.active; i++) {
    if (pool.len[i] === 0 || pool.age[i] >= pool.life[i]) {
      pool.len[i] = 0;
      if (!spawn(moved)) continue;
      pool.lon[i] = moved[0];
      pool.lat[i] = moved[1];
      pool.age[i] = 0;
      pool.sinceStep[i] = 0;
      pool.speed[i] = 0;
      pool.life[i] = LIFE_MIN_MS + rand() * LIFE_SPAN_MS;
      place(pool, i, true);
      continue;
    }
    if (!advance(field, pool.lon[i], pool.lat[i], seconds, moved)) { pool.len[i] = 0; continue; }
    pool.lon[i] = moved[0];
    pool.lat[i] = moved[1];
    pool.speed[i] = moved[2];
    pool.age[i] += dtMs;
    pool.sinceStep[i] += dtMs;
    // A trail keeps a point every TRAIL_STEP_MS; between them its newest point moves with the particle.
    const push = pool.len[i] < 2 || pool.sinceStep[i] >= TRAIL_STEP_MS;
    if (push) pool.sinceStep[i] = 0;
    place(pool, i, push);
  }
}

/** Segments to stroke, by ink: bucket ``speed * (TRAIL - 1) + age`` (age 0 the newest), each x0, y0, x1, y1 from the
 * older point to the newer. */
export interface Buckets { coords: Float32Array[]; count: Int32Array }

export function makeBuckets(cap: number): Buckets {
  const n = (SPEED_EDGES.length + 1) * (TRAIL - 1);
  return { coords: Array.from({ length: n }, () => new Float32Array(cap * 4)), count: new Int32Array(n) };
}

const speedBucket = (speed: number): number => {
  let b = 0;
  while (b < SPEED_EDGES.length && speed >= SPEED_EDGES[b]) b++;
  return b;
};

const newer = new Float64Array(2);
const older = new Float64Array(2);

/** Projects the trails into ``buckets`` and returns how many segments; a particle whose newest point is out of view is
 * let go (born again next frame). */
export function segments(pool: Pool, view: ScreenView, buckets: Buckets, maxPx = MAX_SEGMENT_PX): number {
  buckets.count.fill(0);
  const t = pool.trail;
  let total = 0;
  for (let i = 0; i < pool.active; i++) {
    const len = pool.len[i];
    if (len === 0) continue;
    let slot = (i * TRAIL + pool.head[i]) * 3;
    if (!project(view, t[slot], t[slot + 1], t[slot + 2], newer)) { pool.len[i] = 0; continue; }
    const ink = speedBucket(pool.speed[i]) * (TRAIL - 1);
    for (let k = 0; k < len - 1; k++) {
      slot = (i * TRAIL + ((pool.head[i] - k - 1 + TRAIL) % TRAIL)) * 3;
      if (!project(view, t[slot], t[slot + 1], t[slot + 2], older)) break;
      if (Math.abs(older[0] - newer[0]) + Math.abs(older[1] - newer[1]) > maxPx) break;
      const b = ink + k, n = buckets.count[b] * 4, c = buckets.coords[b];
      c[n] = older[0]; c[n + 1] = older[1]; c[n + 2] = newer[0]; c[n + 3] = newer[1];
      buckets.count[b]++;
      total++;
      newer[0] = older[0];
      newer[1] = older[1];
    }
  }
  return total;
}
