// A fire as the globe and the cards use it (fusion phase 4, stage 3): FIRMS's detections of the last 24 hours joined
// where their 0.05° cells touch, read from fires.json (written by src/eoatlas/feeds/firms.py) column by column and
// checked again here; who saw it, when, and how strong, in words.

import { FIRE_SHOWN_AFTER_LAST_MS } from "../families/clockRules";
import { uniqueIds } from "../feeds/unique";

const MAX_FIRES = 20_000;
const MAX_MINUTES = 48 * 60;
const ALL_SATELLITES = 15;
const INSTANT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
const FIRE_ID = /^f\d{1,9}$/;
const MINUTE_MS = 60_000;
const MIN_PX = 3;
const MAX_PX = 9;
const PX_PER_DECADE = 1.5;

export const COLUMNS = ["id", "lat", "lon", "span_km", "area_km", "n", "frp_max", "frp_sum", "first", "last", "sats", "night"] as const;
type Column = (typeof COLUMNS)[number];

export type FireRecords = { base: string | null; grid_deg: number; detections: number; fires: number } & { id: string[] } & Record<Exclude<Column, "id">, number[]>;

export interface Fire {
  id: string;
  lat: number;
  lon: number;
  /** The detections' extent, its larger side, km. */
  spanKm: number;
  /** For a piece of a wider burning area, that area's larger side, km; 0 for a fire on its own. */
  areaKm: number;
  detections: number;
  frpMax: number;
  frpSum: number;
  firstMs: number;
  lastMs: number;
  satellites: number;
  night: number;
}

const isCount = (max: number) => (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;
const isAmount = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1e7;
const CHECKS: Record<Exclude<Column, "id">, (v: unknown, i: number, r: Record<string, unknown[]>) => boolean> = {
  lat: (v) => typeof v === "number" && Math.abs(v) <= 90,
  lon: (v) => typeof v === "number" && Math.abs(v) <= 180,
  span_km: isAmount,
  area_km: isAmount,
  n: (v) => isCount(1e6)(v) && (v as number) >= 1,
  frp_max: isAmount,
  frp_sum: isAmount,
  first: isCount(MAX_MINUTES),
  last: (v, i, r) => isCount(MAX_MINUTES)(v) && (v as number) >= (r.first[i] as number),
  sats: isCount(ALL_SATELLITES),
  night: (v, i, r) => isCount(1e6)(v) && (v as number) <= (r.n[i] as number),
};

export function isFireRecords(v: unknown): v is FireRecords {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  const ids = r.id;
  if (!Array.isArray(ids) || ids.length > MAX_FIRES || !ids.every((id) => typeof id === "string" && FIRE_ID.test(id)) || !uniqueIds(ids)) return false;
  if (!(r.base === null ? ids.length === 0 : typeof r.base === "string" && INSTANT.test(r.base) && Number.isFinite(Date.parse(r.base)))) return false;
  if (!isCount(1e7)(r.detections) || !isCount(1e7)(r.fires)) return false;
  const cols = r as Record<string, unknown[]>;
  return COLUMNS.every((c) => Array.isArray(r[c]) && (r[c] as unknown[]).length === ids.length)
    && (Object.keys(CHECKS) as (keyof typeof CHECKS)[]).every((c) => cols[c].every((x, i) => CHECKS[c](x, i, cols)));
}

export function decodeFires(r: FireRecords): Fire[] {
  const base = r.base ? Date.parse(r.base) : 0;
  return r.id.map((id, i) => ({
    id, lat: r.lat[i], lon: r.lon[i], spanKm: r.span_km[i], areaKm: r.area_km[i], detections: r.n[i],
    frpMax: r.frp_max[i], frpSum: r.frp_sum[i], firstMs: base + r.first[i] * MINUTE_MS, lastMs: base + r.last[i] * MINUTE_MS,
    satellites: r.sats[i], night: r.night[i],
  }));
}

/** Drawn from its first detection until a day after its last: what FIRMS's 24 hours can say at the clock's time. */
const SHOWN_AFTER_LAST_MS = FIRE_SHOWN_AFTER_LAST_MS;
export const fireShownAt = (f: Fire, clockMs: number): boolean => clockMs >= f.firstMs && clockMs <= f.lastMs + SHOWN_AFTER_LAST_MS;

export const pointPx = (frpSum: number): number =>
  Math.min(MAX_PX, Math.max(MIN_PX, MIN_PX + PX_PER_DECADE * Math.log10(1 + Math.max(0, frpSum))));

const VIIRS = [[1, "NOAA-20"], [2, "NOAA-21"]] as const;
const MODIS = [[4, "Terra"], [8, "Aqua"]] as const;

export function satelliteWords(bits: number): string {
  const on = (list: typeof VIIRS | typeof MODIS) => list.filter(([b]) => (bits & b) !== 0).map(([, n]) => n);
  const parts = [["VIIRS", on(VIIRS)], ["MODIS", on(MODIS)]] as const;
  const said = parts.filter(([, names]) => names.length > 0).map(([sensor, names]) => `${sensor} on ${names.join(" and ")}`);
  return said.length ? said.join(" and ") : "satellites not stated";
}

const hhmm = (ms: number) => new Date(ms).toISOString().slice(11, 16);
const mw = (v: number) => (v < 10 ? `${v.toFixed(1)} MW` : `${Math.round(v).toLocaleString("en-GB")} MW`);

/** "Seen 34 times by VIIRS on NOAA-20 and NOAA-21; first at 03:12 UTC, last at 14:40; strongest 56 MW." */
export function fireSummary(f: Fire): string {
  if (f.detections === 1) return `Seen once, at ${hhmm(f.firstMs)} UTC, by ${satelliteWords(f.satellites)}; ${mw(f.frpMax)}.`;
  return `Seen ${f.detections.toLocaleString("en-GB")} times by ${satelliteWords(f.satellites)}; first at ${hhmm(f.firstMs)} UTC, last at ${hhmm(f.lastMs)}; strongest ${mw(f.frpMax)}.`;
}

export { hhmm, mw };
