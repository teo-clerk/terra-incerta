// Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/layers/wind/model.js
// Changed: sampling returns a new vector and moving a point returns a new point (the original filled in the object it
// was given); the colour ramp stays behind (the site draws in its own inks). New: the blend between two forecast
// steps at the clock's time, and the wind in words.

/** A north-to-south grid of wind (m/s) wrapping round the globe: ``la1``/``lo1`` is its first point, in degrees. */
export interface WindField {
  u: ArrayLike<number>;
  v: ArrayLike<number>;
  nx: number;
  ny: number;
  lo1: number;
  la1: number;
  dx: number;
  dy: number;
}

/** Eastward (u) and northward (v) wind, m/s. */
export interface Wind { u: number; v: number }
export interface GeoPoint { lon: number; lat: number }
/** A forecast's steps, oldest first, each valid at its time. */
export type WindSteps = readonly { validMs: number; field: WindField }[];
/** Two steps around a time and how far between them it is (0 at the first). */
export interface Blend { a: WindField; b: WindField; t: number }

const DEGREE_M = 111_320;
const MAX_LAT = 89;
const MS_TO_KMH = 3.6;
const MS_TO_KN = 3600 / 1852;
const POINTS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"] as const;

/** A longitude in [-180, 180). */
export const normalizeLongitude = (lon: number): number => ((((lon + 180) % 360) + 360) % 360) - 180;

const lerp2 = (a: ArrayLike<number>, i: number, j: number, k: number, l: number, tx: number, ty: number) =>
  (a[i] * (1 - tx) + a[j] * tx) * (1 - ty) + (a[k] * (1 - tx) + a[l] * tx) * ty;

/** The wind at a point, bilinear between the grid's four nearest points; calm for a point that is not a number. */
export function sampleWind(field: WindField, lon: number, lat: number): Wind {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return { u: 0, v: 0 };
  const { u, v, nx, ny, lo1, la1, dx, dy } = field;
  const x = ((normalizeLongitude(lon - lo1) + 360) % 360) / dx;
  const y = Math.max(0, Math.min(ny - 1, (la1 - lat) / dy));
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const tx = x - x0, ty = y - y0;
  const left = ((x0 % nx) + nx) % nx, right = (left + 1) % nx;
  const y1 = Math.min(ny - 1, y0 + 1);
  const [a, b, c, d] = [y0 * nx + left, y0 * nx + right, y1 * nx + left, y1 * nx + right];
  return { u: lerp2(u, a, b, c, d, tx, ty), v: lerp2(v, a, b, c, d, tx, ty) };
}

export const metersPerDegreeLon = (lat: number): number => DEGREE_M * Math.cos((lat * Math.PI) / 180);
export const windSpeed = (u: number, v: number): number => Math.hypot(u, v);

/** Where a point is after the wind has carried it for ``seconds`` (``speedScale`` speeds the drawing up). */
export function advect(p: GeoPoint, wind: Wind, seconds: number, speedScale = 1): GeoPoint {
  return {
    lon: normalizeLongitude(p.lon + (wind.u * seconds * speedScale) / metersPerDegreeLon(p.lat)),
    lat: Math.max(-MAX_LAT, Math.min(MAX_LAT, p.lat + (wind.v * seconds * speedScale) / DEGREE_M)),
  };
}

/** The two steps around ``ms`` and the share of the way between them; null before the first or after the last. */
export function blendAt(steps: WindSteps, ms: number): Blend | null {
  if (steps.length === 0 || !(ms >= steps[0].validMs) || ms > steps[steps.length - 1].validMs) return null;
  for (let i = 0; i < steps.length - 1; i++) {
    const a = steps[i], b = steps[i + 1];
    if (ms <= b.validMs) return { a: a.field, b: b.field, t: ms === b.validMs ? 1 : (ms - a.validMs) / (b.validMs - a.validMs) };
  }
  const last = steps[steps.length - 1].field;
  return { a: last, b: last, t: 0 };
}

export function sampleBlend(blend: Blend, lon: number, lat: number): Wind {
  const a = sampleWind(blend.a, lon, lat);
  if (blend.t === 0) return a;
  const b = sampleWind(blend.b, lon, lat);
  if (blend.t === 1) return b;
  return { u: a.u + (b.u - a.u) * blend.t, v: a.v + (b.v - a.v) * blend.t };
}

/** "36 km/h (19 kn) from the north": the speed, and the compass point the wind blows from. */
export function windWords(u: number, v: number): string {
  const speed = windSpeed(u, v);
  if (speed * MS_TO_KMH < 1) return "calm";
  const from = ((Math.atan2(-u, -v) * 180) / Math.PI + 360) % 360;
  return `${Math.round(speed * MS_TO_KMH)} km/h (${Math.round(speed * MS_TO_KN)} kn) from the ${POINTS[Math.round(from / 45) % 8]}`;
}
