// Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/layers/wind/streamlines.js
// Changed: typed; sampling returns new vectors (wind/model.ts) instead of filling a shared scratch object. The bake,
// its seeds, its limits and the grouping are as the original has them.

import { metersPerDegreeLon, normalizeLongitude, sampleWind, type WindField } from "./model";

/** At most this many paths, however many are asked for. */
export const WIND_PATH_LIMIT = 7200;
export const WIND_NARROW_PATH_LIMIT = 1200;
/** Steps each way from a path's seed. */
export const WIND_PATH_STEPS = 16;
export const WIND_CELL_DEGREES = 30;
const DEGREE_M = 111_320;
const GOLDEN_ANGLE = 137.50776405003785;
const GOLDEN_SHARE = 0.6180339887498949;
const CALM_MS = 0.15;
const MAX_PATH_LAT = 88.5;
const MAX_SEED_LAT = 88;
/** No step moves a point more than this many degrees, so fast winds near the poles stay bounded. */
const MAX_STEP_DEG = 0.75;

/** A rectangle in degrees, east of west (east may run past 180° across the date line). */
export interface Bounds { west: number; east: number; south: number; north: number }
export interface WindPath {
  /** [lon, lat] points; along the path is downwind. */
  coordinates: [number, number][];
  /** The wind's speed at the seed, m/s. */
  speed: number;
  seed: number;
  /** Where along a repeating animation this path starts, 0 to 1. */
  phase: number;
}
export interface BakeOptions { count?: number; steps?: number; stepSeconds?: number; bounds?: Bounds | null }

function within(bounds: Bounds | null, lon: number, lat: number): boolean {
  if (!bounds) return true;
  if (lat < bounds.south || lat > bounds.north) return false;
  return ((((lon - bounds.west) % 360) + 360) % 360) <= bounds.east - bounds.west;
}

/** One bounded midpoint step of ``seconds`` of the field's own time; null where the path must stop. */
function advance(field: WindField, point: [number, number], seconds: number, bounds: Bounds | null): [number, number] | null {
  const w = sampleWind(field, point[0], point[1]);
  if (!Number.isFinite(w.u + w.v) || Math.hypot(w.u, w.v) < CALM_MS) return null;
  const lonRate = w.u / metersPerDegreeLon(point[1]);
  const latRate = w.v / DEGREE_M;
  const dt = Math.sign(seconds) * Math.min(Math.abs(seconds), MAX_STEP_DEG / Math.max(Math.abs(lonRate), Math.abs(latRate), 1e-12));
  const midLat = point[1] + latRate * dt * 0.5;
  if (Math.abs(midLat) > MAX_PATH_LAT) return null;
  const mid = sampleWind(field, point[0] + lonRate * dt * 0.5, midLat);
  if (!Number.isFinite(mid.u + mid.v)) return null;
  const lon = normalizeLongitude(point[0] + (mid.u * dt) / metersPerDegreeLon(midLat));
  const lat = point[1] + (mid.v * dt) / DEGREE_M;
  if (Math.abs(lat) > MAX_PATH_LAT || Math.abs(lon - point[0]) > 180) return null;
  if (Math.abs(lon - point[0]) + Math.abs(lat - point[1]) < 1e-8) return null;
  return within(bounds, lon, lat) ? [lon, lat] : null;
}

const clampInt = (value: number | undefined, fallback: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, Math.floor(Number.isFinite(value) ? (value as number) : fallback)));

/**
 * Streamlines baked once from one forecast step. Seeds are spread evenly by area (no crowding at the poles); each
 * path runs upwind and downwind from its seed and stops at the date line seam, near the poles, in calm or missing
 * wind, or at ``bounds``.
 */
export function bakeWindStreamlines(field: WindField | null, { count = WIND_PATH_LIMIT, steps = WIND_PATH_STEPS, stepSeconds = 1800, bounds = null }: BakeOptions = {}): WindPath[] {
  if (!field || field.nx < 2 || field.ny < 2 || !(field.dx > 0) || !(field.dy > 0) || !field.u || !field.v) return [];
  const budget = clampInt(count, WIND_PATH_LIMIT, 0, WIND_PATH_LIMIT);
  const halfSteps = clampInt(steps, WIND_PATH_STEPS, 1, WIND_PATH_STEPS);
  const interval = Math.min(3600, Math.max(1, Number.isFinite(stepSeconds) ? stepSeconds : 1800));
  const rad = Math.PI / 180;
  const south = Math.max(-MAX_SEED_LAT, bounds ? bounds.south : -MAX_SEED_LAT) * rad;
  const north = Math.min(MAX_SEED_LAT, bounds ? bounds.north : MAX_SEED_LAT) * rad;
  const lonSpan = bounds ? bounds.east - bounds.west : 360;
  const paths: WindPath[] = [];
  for (let seed = 0; seed < budget; seed++) {
    const lon = bounds ? normalizeLongitude(bounds.west + ((seed * GOLDEN_ANGLE) % lonSpan)) : normalizeLongitude(seed * GOLDEN_ANGLE);
    const share = (seed + 0.5) / budget;
    const lat = Math.asin(Math.sin(south) + share * (Math.sin(north) - Math.sin(south))) / rad;
    const centre: [number, number] = [lon, lat];
    const w = sampleWind(field, lon, lat);
    const speed = Math.hypot(w.u, w.v);
    if (!Number.isFinite(speed) || speed < CALM_MS) continue;
    const trace = (direction: number) => {
      const points: [number, number][] = [];
      let point: [number, number] | null = centre;
      for (let step = 0; step < halfSteps && point; step++) {
        point = advance(field, point, direction * interval, bounds);
        if (point) points.push(point);
      }
      return points;
    };
    const coordinates = [...trace(-1).reverse(), centre, ...trace(1)];
    if (coordinates.length < 3) continue;
    paths.push({ coordinates, speed, seed, phase: ((seed + 1) * GOLDEN_SHARE) % 1 });
  }
  return paths;
}

/** Paths grouped by the cell (``cellDegrees`` square) of their middle point, keeping their order within each cell. */
export function groupWindPaths(paths: readonly WindPath[], cellDegrees = WIND_CELL_DEGREES): { id: number; paths: WindPath[] }[] {
  if (!Number.isFinite(cellDegrees) || cellDegrees <= 0 || cellDegrees > 180) throw new RangeError("Wind cell size must be between 0 and 180 degrees");
  const columns = Math.ceil(360 / cellDegrees);
  const rows = Math.ceil(180 / cellDegrees);
  const cells = new Map<number, WindPath[]>();
  for (const path of paths) {
    const [lon, lat] = path.coordinates[Math.floor(path.coordinates.length / 2)];
    const column = Math.floor((normalizeLongitude(lon) + 180) / cellDegrees);
    const row = Math.min(rows - 1, Math.max(0, Math.floor((lat + 90) / cellDegrees)));
    const id = row * columns + column;
    // The arrays are this function's own, built here: pushing changes nothing the caller holds.
    const cell = cells.get(id);
    if (cell) cell.push(path);
    else cells.set(id, [path]);
  }
  return [...cells.entries()].map(([id, cellPaths]) => ({ id, paths: cellPaths }));
}
