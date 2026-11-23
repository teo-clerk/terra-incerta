// The interference map's file (fusion phase 7, stage 4), written by the air scan (src/eoatlas/feeds/adsblol.py) from
// one scan of adsb.lol: the circles scanned and one cell per hexagon with an aircraft, its counts and its band. Read
// here as strictly as the job and the publish check write it. Drawn from the scan's time for a few hours, fading by
// the shared rule for a report that ages (uncertainty/ink.ts), the clock taken only up to now as the ships' is.

import { loadFeedFile, type FeedFile } from "../feeds/load";
import { scanOfItsFile } from "../feeds/scanTime";
import { cellIdAt } from "./hexgrid";
import type { FamilySpan } from "../feeds/spans";
import { formatDate, formatTime } from "../lib/format";
import { movingInk } from "../uncertainty/ink";

export type Band = "low" | "medium" | "high";
export interface GnssCell {
  id: string;
  lat: number;
  lon: number;
  /** Six corners, [lat, lon]. */
  ring: [number, number][];
  aircraft: number;
  degraded: number;
  percent: number;
  level: Band;
}
export interface GnssRecords {
  scan: {
    from: string;
    seconds: number;
    /** [lat, lon, radius km] of each circle that answered. */
    circles: [number, number, number][];
    circles_asked: number;
    edge_km: number;
    aircraft: number;
    degraded: number;
  };
  cells: GnssCell[];
}
export interface LoadedGnss {
  file: Omit<FeedFile<unknown>, "records">;
  records: GnssRecords;
  scanMs: number;
}

/** A scan says nothing of the sky this long after it. */
export const KEEP_MS = 6 * 3_600_000;
/** The job and the publish check refuse more. */
export const MAX_GNSS_BYTES = 2 * 1024 * 1024;
const MAX_CELLS = 5000;
const INSTANT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
const CELL_ID = /^e\d{1,3}:-?\d{1,6},-?\d{1,6}$/;
const LEVELS: readonly Band[] = ["low", "medium", "high"];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const count = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
/** Over Europe and its neighbours, as the publish check holds them. */
const place = (lat: unknown, lon: unknown): boolean => num(lat) && num(lon) && lat >= 25 && lat <= 75 && lon >= -30 && lon <= 60;

/** gpsjam.org's share and band, as the job works them out (src/eoatlas/feeds/gnss.py): a cell must agree with them. */
const shareOf = (aircraft: number, degraded: number): number => (100 * Math.max(0, degraded - 1)) / aircraft;
const bandOf = (percent: number): Band => (percent < 2 ? "low" : percent <= 10 ? "medium" : "high");

/** Six distinct corners within one and a half edges of the cell's middle: a hexagon of the scan's own size. */
function isHexagonRound(ring: unknown[], lat: number, lon: number, edgeKm: number): boolean {
  if (ring.length !== 6 || !ring.every((p) => Array.isArray(p) && p.length === 2 && place(p[0], p[1]))) return false;
  const corners = ring as [number, number][];
  const reachDeg = (1.5 * edgeKm) / 111;
  const wide = reachDeg / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  return new Set(corners.map(([a, b]) => `${a},${b}`)).size === 6
    && corners.every(([a, b]) => Math.abs(a - lat) <= reachDeg && Math.abs(b - lon) <= wide);
}

function isCell(v: unknown, edgeKm: number): v is GnssCell {
  if (!isObject(v) || typeof v.id !== "string" || !CELL_ID.test(v.id) || !v.id.startsWith(`e${edgeKm}:`) || !place(v.lat, v.lon)) return false;
  if (!Array.isArray(v.ring) || !isHexagonRound(v.ring, v.lat as number, v.lon as number, edgeKm)) return false;
  if (!count(v.aircraft) || !count(v.degraded) || v.aircraft < 1 || v.degraded > v.aircraft) return false;
  // The band from the counts' unrounded share, as the job bands it: 2 of 51 aircraft is 1.96 %, written 2.0 and low.
  const share = shareOf(v.aircraft, v.degraded);
  if (!num(v.percent) || Math.abs(v.percent - share) > 0.1) return false;
  return LEVELS.includes(v.level as Band) && v.level === bandOf(share);
}

function isScan(v: unknown): v is GnssRecords["scan"] {
  if (!isObject(v) || typeof v.from !== "string" || !INSTANT.test(v.from) || !Number.isFinite(Date.parse(v.from))) return false;
  if (!num(v.seconds) || !num(v.edge_km) || v.edge_km < 5 || v.edge_km > 200 || !count(v.aircraft) || !count(v.degraded)) return false;
  if (!count(v.circles_asked) || !Array.isArray(v.circles) || v.circles.length < 1 || v.circles.length > v.circles_asked) return false;
  return v.circles.every((c) => Array.isArray(c) && c.length === 3 && place(c[0], c[1]) && num(c[2]) && c[2] > 0 && c[2] < 1000);
}

export function isGnssRecords(v: unknown): v is GnssRecords {
  if (!isObject(v) || !isScan(v.scan) || !Array.isArray(v.cells) || v.cells.length > MAX_CELLS) return false;
  const edgeKm = v.scan.edge_km;
  if (!v.cells.every((c) => isCell(c, edgeKm))) return false;
  const cells = v.cells as GnssCell[];
  if (new Set(cells.map((c) => c.id)).size !== cells.length) return false;
  return cells.reduce((n, c) => n + c.aircraft, 0) === v.scan.aircraft;
}

export async function loadGnss(signal: AbortSignal): Promise<LoadedGnss> {
  const { records, ...file } = await loadFeedFile("gnss", isGnssRecords, signal, { maxBytes: MAX_GNSS_BYTES });
  const scanMs = scanOfItsFile(records.scan.from, file.trueAt);
  if (scanMs === null) throw new Error("The gnss file's scan is not of its own time.");
  return { file, records, scanMs };
}

/** Whether the map is drawn at the clock's time, and how strongly: from the scan, fading after a while, gone after
 * KEEP_MS. A clock ahead of now counts as now (it plays at 60 times from landing). */
export function gnssAt(scanMs: number, clockMs: number, nowMs: number): { draw: boolean; alpha: number; ageMs: number } {
  const ageMs = Math.min(clockMs, nowMs) - scanMs;
  if (ageMs < 0) return { draw: false, alpha: 0, ageMs };
  const ink = movingInk({ ageMs, speedMps: null, limitMs: KEEP_MS });
  return { draw: ink.draw, alpha: ink.draw ? ink.alpha : 0, ageMs };
}

/** The cell under a place, if the map is drawn at the clock's time (worked out here, during render, not read from the
 * layer, which learns the time only after it). */
export function cellAtTime(g: Pick<LoadedGnss, "records" | "scanMs">, lat: number, lon: number, clockMs: number, nowMs: number): GnssCell | null {
  if (!gnssAt(g.scanMs, clockMs, nowMs).draw) return null;
  const id = cellIdAt(lat, lon, g.records.scan.edge_km);
  return g.records.cells.find((c) => c.id === id) ?? null;
}

export const gnssSpan = (scanMs: number): FamilySpan => ({
  label: "aircraft navigation reports", fromMs: scanMs, toMs: scanMs + KEEP_MS,
  covers: `the six hours from a scan at ${formatTime(new Date(scanMs))} UTC, ${formatDate(new Date(scanMs))}`,
});
