// Ships' position reports from Digitraffic's AIS service (fusion phase 7, stage 1): its answer read strictly, and the
// fleet the page keeps of them this visit. AIS has its own "not available" values for speed, course, heading and
// status; they become unknown here, never numbers. A record that cannot be placed or named is skipped and counted, so
// one bad ship does not lose the rest.

import type { Fix } from "./motion";

/** A ship whose newest report is older than this is not drawn, and is let go. */
export const KEEP_SILENT_MS = 60 * 60_000;
/** A report dated later than now by more than this is not taken (clocks differ by a little; a report days ahead would
 * otherwise freeze its ship until then, every real report after it older than it). */
export const FUTURE_SLACK_MS = 2 * 60_000;
/** A ship's trail this visit: at most this many fixes (about three hours at a report a minute). */
export const TRAIL_FIXES = 180;
/** An answer with more ships than this is not read (Digitraffic's covers about a thousand). */
const MAX_SHIPS = 20_000;
/** No vessel goes faster than this; a report that says so is not believed. */
const MAX_VESSEL_KN = 60;
/** AIS's speed for a vessel: tenths of a knot, 102.2 meaning "that or more" and 102.3 "not available". */
const VESSEL_SPEED_LIMIT_KN = 102.2;
/** A search-and-rescue aircraft's speed: whole knots, 1022 meaning "that or more" and 1023 "not available". */
const AIRCRAFT_SPEED_LIMIT_KN = 1022;

export type ShipKind = "vessel" | "sar-aircraft";
/** Where the position came from, from the report's seconds field: 0–60 the ship's positioning receiver (60 when it
 * gave no second), 61 typed in by hand, 62 dead reckoning, 63 the positioning system not working. */
export type FixSource = "receiver" | "manual" | "dead-reckoning" | "inoperative";

export interface ShipReport {
  mmsi: number;
  kind: ShipKind;
  /** When Digitraffic received the report (ms since the epoch). */
  atMs: number;
  lat: number;
  lon: number;
  speedKn: number | null;
  courseDeg: number | null;
  headingDeg: number | null;
  /** AIS navigational status 0–14 (underway, at anchor, moored, …); null when not given (15). */
  status: number | null;
  /** "high" within 10 m, "low" worse, as the ship's receiver says. */
  accuracy: "high" | "low";
  source: FixSource;
}

export interface Ship {
  mmsi: number;
  kind: ShipKind;
  /** This visit's positions, oldest first. */
  fixes: readonly Fix[];
  last: ShipReport;
}

export type Fleet = ReadonlyMap<number, Ship>;

export interface Locations {
  /** When Digitraffic last updated what it served (ms since the epoch); the next request asks for what came after. */
  updatedMs: number;
  reports: ShipReport[];
  /** Records that could not be read. */
  skipped: number;
}

/** Search-and-rescue aircraft carry MMSIs 111MIDxxx (ITU-R M.585). */
export const shipKind = (mmsi: number): ShipKind => (Math.floor(mmsi / 1e6) === 111 ? "sar-aircraft" : "vessel");

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function speed(kind: ShipKind, v: unknown): number | null {
  const s = num(v);
  if (s === null || s < 0) return null;
  if (kind === "sar-aircraft") return s < AIRCRAFT_SPEED_LIMIT_KN ? s : null;
  return s < VESSEL_SPEED_LIMIT_KN && s <= MAX_VESSEL_KN ? s : null;
}

function angle(v: unknown, below: number): number | null {
  const a = num(v);
  return a !== null && a >= 0 && a < below ? a : null;
}

function source(v: unknown): FixSource {
  const s = num(v);
  if (s === 61) return "manual";
  if (s === 62) return "dead-reckoning";
  if (s === 63) return "inoperative";
  return "receiver";
}

function readReport(f: unknown): ShipReport | null {
  if (!isRecord(f) || !isRecord(f.properties) || !isRecord(f.geometry)) return null;
  const p = f.properties;
  const mmsi = num(f.mmsi);
  if (mmsi === null || !Number.isInteger(mmsi) || mmsi < 100_000_000 || mmsi > 999_999_999) return null;
  const c = f.geometry.coordinates;
  if (!Array.isArray(c) || c.length < 2) return null;
  const lon = num(c[0]);
  const lat = num(c[1]);
  if (lon === null || lat === null || lon < -180 || lon > 180 || lat < -90 || lat > 90) return null;
  const atMs = num(p.timestampExternal);
  if (atMs === null || atMs <= 0) return null;
  const kind = shipKind(mmsi);
  const status = num(p.navStat);
  return {
    mmsi, kind, atMs, lat, lon, speedKn: speed(kind, p.sog), courseDeg: angle(p.cog, 360), headingDeg: angle(p.heading, 360),
    status: status !== null && Number.isInteger(status) && status >= 0 && status <= 14 ? status : null,
    accuracy: p.posAcc === true ? "high" : "low", source: source(p.timestamp),
  };
}

/** Reads Digitraffic's answer to `/api/ais/v1/locations`. Throws if it is not that answer at all. */
export function parseLocations(json: unknown): Locations {
  if (!isRecord(json) || json.type !== "FeatureCollection" || !Array.isArray(json.features)) {
    throw new Error("Digitraffic's answer is not a list of ships");
  }
  const updatedMs = typeof json.dataUpdatedTime === "string" ? Date.parse(json.dataUpdatedTime) : Number.NaN;
  if (!Number.isFinite(updatedMs)) throw new Error("Digitraffic's answer has no time it was updated");
  if (json.features.length > MAX_SHIPS) throw new Error(`Digitraffic's answer lists too many ships (${json.features.length})`);
  const newest = new Map<number, ShipReport>();
  let skipped = 0;
  for (const f of json.features) {
    const r = readReport(f);
    if (r === null) { skipped += 1; continue; }
    const had = newest.get(r.mmsi);
    if (!had || r.atMs > had.atMs) newest.set(r.mmsi, r);
  }
  return { updatedMs, reports: [...newest.values()], skipped };
}

/** The fleet with these reports added (any dated later than `nowMs` plus a little skipped), and ships silent for over
 * an hour by `nowMs` let go. `nowMs` is Digitraffic's time as near as it is known (feed.ts). The fleet given is not
 * changed. */
export function mergeReports(fleet: Fleet, reports: readonly ShipReport[], nowMs: number): Map<number, Ship> {
  const next = new Map(fleet);
  for (const r of reports) {
    if (r.atMs > nowMs + FUTURE_SLACK_MS) continue;
    const had = next.get(r.mmsi);
    if (had && r.atMs <= had.last.atMs) continue;
    const fix = { atMs: r.atMs, lat: r.lat, lon: r.lon };
    const fixes = had ? [...had.fixes, fix].slice(-TRAIL_FIXES) : [fix];
    next.set(r.mmsi, { mmsi: r.mmsi, kind: r.kind, fixes, last: r });
  }
  for (const [mmsi, ship] of next) if (nowMs - ship.last.atMs > KEEP_SILENT_MS) next.delete(mmsi);
  return next;
}
