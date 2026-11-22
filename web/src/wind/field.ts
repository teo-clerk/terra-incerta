// The wind as a particle frame reads it (fusion phase 5, stage 3): the two forecast steps around the clock blended
// into one field once per clock time, then sampled and stepped in place over typed arrays. The ported functions in
// model.ts return a new object per call, which at thousands of particles a frame is garbage the frame pays for; these
// give the same numbers (field.test.ts) and write into buffers the caller owns.

import { blendAt, normalizeLongitude, type WindField, type WindSteps } from "./model";

const DEGREE_M = 111_320;
/** A particle is let go past this latitude, where a degree of longitude shrinks to nothing. */
export const MAX_PARTICLE_LAT = 85;

/** One field for a time between two steps (the step itself at its own time); null outside the steps. ``scratch``,
 * if given, receives the blend (the steps are never written). */
export function blendField(steps: WindSteps, ms: number, scratch?: { u: Float32Array; v: Float32Array }): WindField | null {
  const blend = blendAt(steps, ms);
  if (!blend) return null;
  if (blend.t === 0) return blend.a;
  if (blend.t === 1) return blend.b;
  const { a, b, t } = blend;
  const n = a.u.length;
  const u = scratch && scratch.u.length === n ? scratch.u : new Float32Array(n);
  const v = scratch && scratch.v.length === n ? scratch.v : new Float32Array(n);
  for (let i = 0; i < n; i++) {
    u[i] = a.u[i] + (b.u[i] - a.u[i]) * t;
    v[i] = a.v[i] + (b.v[i] - a.v[i]) * t;
  }
  return { ...a, u, v };
}

/** As model.ts ``sampleWind``, into ``out`` (u, v). */
export function sampleInto(field: WindField, lon: number, lat: number, out: Float64Array): void {
  const { u, v, nx, ny, lo1, la1, dx, dy } = field;
  const x = ((normalizeLongitude(lon - lo1) + 360) % 360) / dx;
  const y = Math.max(0, Math.min(ny - 1, (la1 - lat) / dy));
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const tx = x - x0, ty = y - y0;
  const left = ((x0 % nx) + nx) % nx, right = (left + 1) % nx;
  const y1 = Math.min(ny - 1, y0 + 1);
  const a = y0 * nx + left, b = y0 * nx + right, c = y1 * nx + left, d = y1 * nx + right;
  out[0] = (u[a] * (1 - tx) + u[b] * tx) * (1 - ty) + (u[c] * (1 - tx) + u[d] * tx) * ty;
  out[1] = (v[a] * (1 - tx) + v[b] * tx) * (1 - ty) + (v[c] * (1 - tx) + v[d] * tx) * ty;
}

const wind = new Float64Array(2);

/** As model.ts ``advect`` of ``sampleWind``, into ``out`` (lon, lat, the speed it moved at); false where the point
 * would pass ``MAX_PARTICLE_LAT``. */
export function advance(field: WindField, lon: number, lat: number, seconds: number, out: Float64Array): boolean {
  sampleInto(field, lon, lat, wind);
  const nextLat = lat + (wind[1] * seconds) / DEGREE_M;
  if (!(Math.abs(nextLat) <= MAX_PARTICLE_LAT)) return false;
  out[0] = normalizeLongitude(lon + (wind[0] * seconds) / (DEGREE_M * Math.cos((lat * Math.PI) / 180)));
  out[1] = nextLat;
  out[2] = Math.hypot(wind[0], wind[1]);
  return true;
}
