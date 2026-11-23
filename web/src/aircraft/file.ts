// The still picture of air traffic (fusion phase 7, stage 4), written by the air scan (src/eoatlas/feeds/aircraft.py)
// from one scan of adsb.lol: each aircraft heard in the air, once, as columns. Read here as strictly as the job and
// the publish check write it. Drawn from the scan's time for the job's three hours between scans, fading by the
// shared rule for a report that ages (uncertainty/ink.ts), the clock taken only up to now as the ships' is.

import { loadFeedFile, type FeedFile } from "../feeds/load";
import type { FamilySpan } from "../feeds/spans";
import { formatDate, formatTime } from "../lib/format";
import { movingInk } from "../uncertainty/ink";

export type PlaneSource = "adsb" | "mlat" | "tisb" | "other";
export interface AircraftRecords {
  scan: { from: string; seconds: number; circles: [number, number, number][]; circles_asked: number; aircraft: number };
  id: string[];
  callsign: (string | null)[];
  type: (string | null)[];
  alt_ft: number[];
  gs_kt: (number | null)[];
  track: (number | null)[];
  lat: number[];
  lon: number[];
  /** Each report's time, in whole seconds from the scan's start. */
  t: number[];
  source: PlaneSource[];
}
export interface Plane {
  id: string;
  callsign: string | null;
  type: string | null;
  altFt: number;
  gsKt: number | null;
  track: number | null;
  lat: number;
  lon: number;
  atMs: number;
  source: PlaneSource;
}
export interface LoadedAircraft {
  file: Omit<FeedFile<unknown>, "records">;
  planes: Plane[];
  scan: AircraftRecords["scan"];
  scanMs: number;
}

/** The job asks again after this; a picture older says nothing of the sky. */
export const KEEP_MS = 3 * 3_600_000;
/** The publish check refuses more. */
export const MAX_AIRCRAFT_BYTES = 3 * 1024 * 1024;
const MAX_AIRCRAFT = 20_000;
const INSTANT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
const HEX = /^~?[0-9a-f]{6}$/;
const CALLSIGN = /^[A-Z0-9]{1,8}$/;
const TYPE = /^[A-Z0-9]{2,4}$/;
const SOURCES: readonly PlaneSource[] = ["adsb", "mlat", "tisb", "other"];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const whole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
const column = (v: unknown, n: number, ok: (x: unknown) => boolean): boolean => Array.isArray(v) && v.length === n && v.every(ok);
const word = (re: RegExp) => (x: unknown) => x === null || (typeof x === "string" && re.test(x));

function isScan(v: unknown): v is AircraftRecords["scan"] {
  if (!isObject(v) || typeof v.from !== "string" || !INSTANT.test(v.from) || !Number.isFinite(Date.parse(v.from))) return false;
  if (!num(v.seconds) || !whole(v.circles_asked) || !whole(v.aircraft) || v.aircraft < 0 || v.aircraft > MAX_AIRCRAFT) return false;
  return Array.isArray(v.circles) && v.circles.length >= 1 && v.circles.length <= v.circles_asked;
}

export function isAircraftRecords(v: unknown): v is AircraftRecords {
  if (!isObject(v) || !isScan(v.scan)) return false;
  const n = v.scan.aircraft;
  if (!column(v.id, n, (x) => typeof x === "string" && HEX.test(x)) || new Set(v.id as string[]).size !== n) return false;
  return column(v.callsign, n, word(CALLSIGN)) && column(v.type, n, word(TYPE))
    && column(v.alt_ft, n, (x) => whole(x) && x >= -2000 && x <= 60_000)
    && column(v.gs_kt, n, (x) => x === null || (whole(x) && x >= 0 && x <= 1500))
    && column(v.track, n, (x) => x === null || (whole(x) && x >= 0 && x < 360))
    && column(v.lat, n, (x) => num(x) && x >= 25 && x <= 75) && column(v.lon, n, (x) => num(x) && x >= -30 && x <= 60)
    && column(v.t, n, (x) => whole(x) && x >= -60 && x <= 900)
    && column(v.source, n, (x) => SOURCES.includes(x as PlaneSource));
}

export function planesOf(r: AircraftRecords): Plane[] {
  const fromMs = Date.parse(r.scan.from);
  return r.id.map((id, i) => ({
    id, callsign: r.callsign[i], type: r.type[i], altFt: r.alt_ft[i], gsKt: r.gs_kt[i], track: r.track[i],
    lat: r.lat[i], lon: r.lon[i], atMs: fromMs + r.t[i] * 1000, source: r.source[i],
  }));
}

/** A scan's time and the file's own "true at" agree within this. */
const MAX_SCAN_SKEW_MS = 3_600_000;

export async function loadAircraft(signal: AbortSignal): Promise<LoadedAircraft> {
  const { records, ...file } = await loadFeedFile("aircraft", isAircraftRecords, signal, { maxBytes: MAX_AIRCRAFT_BYTES });
  const scanMs = Date.parse(records.scan.from);
  if (Math.abs(scanMs - file.trueAt.getTime()) > MAX_SCAN_SKEW_MS) throw new Error("The aircraft file's scan is not of its own time.");
  return { file, planes: planesOf(records), scan: records.scan, scanMs };
}

/** Whether the picture is drawn at the clock's time, and how strongly. A clock ahead of now counts as now. */
export function aircraftAt(scanMs: number, clockMs: number, nowMs: number): { draw: boolean; alpha: number; ageMs: number } {
  const ageMs = Math.min(clockMs, nowMs) - scanMs;
  if (ageMs < 0) return { draw: false, alpha: 0, ageMs };
  const ink = movingInk({ ageMs, speedMps: null, limitMs: KEEP_MS });
  return { draw: ink.draw, alpha: ink.draw ? ink.alpha : 0, ageMs };
}

export const aircraftSpan = (scanMs: number): FamilySpan => ({
  label: "aircraft pictures", fromMs: scanMs, toMs: scanMs + KEEP_MS,
  covers: `the three hours from a scan at ${formatTime(new Date(scanMs))} UTC, ${formatDate(new Date(scanMs))}`,
});
