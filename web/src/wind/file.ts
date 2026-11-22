// The wind file the scheduled job writes (src/eoatlas/feeds/gfs.py; fusion phase 5): NOAA GFS's wind 10 m above the
// ground on the 1° grid, from one cycle, in steps three hours apart, in whole decimetres a second. Checked here as
// strictly as the job and the publish check do, then turned into fields of m/s for the model (wind/model.ts).

import { formatDate, formatTime } from "../lib/format";
import { loadFeedFile, type FeedFile } from "../feeds/load";
import type { FamilySpan } from "../feeds/spans";
import type { WindSteps } from "./model";

export const WIND_GRID = { nx: 360, ny: 181, lo1: 0, la1: 90, dx: 1, dy: 1 } as const;
const POINTS = WIND_GRID.nx * WIND_GRID.ny;
const STEP_MS = 3 * 3_600_000;
const MIN_STEPS = 2;
/** The job writes seven (its run's start to 18 hours ahead); the publish check takes the same. */
const MAX_STEPS = 7;
/** 150 m/s: the job refuses anything faster, as no 10 m wind is. */
const MAX_DM = 1500;
/** The job and the publish check refuse more; so does the page, before parsing. */
export const MAX_WIND_BYTES = 5 * 1024 * 1024;
const INSTANT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;

export interface WindRecords {
  grid: { nx: number; ny: number; lo1: number; la1: number; dx: number; dy: number };
  issued: string;
  steps: { valid: string; u: number[]; v: number[] }[];
}

/** The wind file once read: its credits and times, and its steps as fields; the parsed numbers are not kept. */
export interface LoadedWind {
  file: Omit<FeedFile<unknown>, "records">;
  steps: WindSteps;
  issuedMs: number;
  fromMs: number;
  toMs: number;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const instantMs = (v: unknown): number | null => (typeof v === "string" && INSTANT.test(v) && Number.isFinite(Date.parse(v)) ? Date.parse(v) : null);

function isGrid(v: unknown): boolean {
  if (!isObject(v)) return false;
  return (Object.keys(WIND_GRID) as (keyof typeof WIND_GRID)[]).every((k) => v[k] === WIND_GRID[k]);
}

function isValues(v: unknown): v is number[] {
  if (!Array.isArray(v) || v.length !== POINTS) return false;
  for (let i = 0; i < POINTS; i++) {
    const x: unknown = v[i];
    if (typeof x !== "number" || !Number.isInteger(x) || x > MAX_DM || x < -MAX_DM) return false;
  }
  return true;
}

export function isWindRecords(v: unknown): v is WindRecords {
  if (!isObject(v) || !isGrid(v.grid) || !Array.isArray(v.steps)) return false;
  const issued = instantMs(v.issued);
  if (issued === null || v.steps.length < MIN_STEPS || v.steps.length > MAX_STEPS) return false;
  return v.steps.every((s: unknown, k) => isObject(s) && instantMs(s.valid) === issued + k * STEP_MS && isValues(s.u) && isValues(s.v));
}

const metres = (dm: readonly number[]): Float32Array => Float32Array.from(dm, (x) => x / 10);

export function toSteps(records: WindRecords): WindSteps {
  return records.steps.map((s) => ({ validMs: Date.parse(s.valid), field: { ...WIND_GRID, u: metres(s.u), v: metres(s.v) } }));
}

export async function loadWind(signal: AbortSignal): Promise<LoadedWind> {
  const { records, ...file } = await loadFeedFile("wind", isWindRecords, signal, { maxBytes: MAX_WIND_BYTES });
  const steps = toSteps(records);
  return { file, steps, issuedMs: Date.parse(records.issued), fromMs: steps[0].validMs, toMs: steps[steps.length - 1].validMs };
}

type Times = Pick<LoadedWind, "issuedMs" | "fromMs" | "toMs">;
/** "06:00 UTC, 22 Nov 2026". */
const stamp = (ms: number): string => `${formatTime(new Date(ms))} UTC, ${formatDate(new Date(ms))}`;
const sameDay = (a: number, b: number): boolean => new Date(a).toISOString().slice(0, 10) === new Date(b).toISOString().slice(0, 10);
const covers = (t: Times): string => `${stamp(t.fromMs)} to ${stamp(t.toMs)}`;

/** The plate's line: which forecast, shown for which time; or that the clock is outside it, and what it covers. */
export function windWhen(t: Times, atMs: number): { inside: boolean; text: string } {
  if (atMs < t.fromMs || atMs > t.toMs) return { inside: false, text: `No wind for the clock's time: this forecast covers ${covers(t)}.` };
  const at = sameDay(atMs, t.issuedMs) ? `${formatTime(new Date(atMs))} UTC` : stamp(atMs);
  return { inside: true, text: `GFS forecast of ${stamp(t.issuedMs)} · for ${at}` };
}

export const windSpan = (t: Times): FamilySpan => ({ label: "wind forecasts", fromMs: t.fromMs, toMs: t.toMs, covers: covers(t) });
