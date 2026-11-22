// A launch as the globe and its card use it (fusion phase 4, stage 1): read from launches.json (written by
// src/eoatlas/feeds/launches.py from Launch Library 2) and checked again here, its time said only as precisely as it
// is known ("sometime in December" is not a countdown), and its status in words.

import { formatDate } from "../lib/format";

export type Precision = "SEC" | "MIN" | "HR" | "DAY" | "W" | "M" | "Q1" | "Q2" | "Q3" | "Q4" | "H1" | "H2" | "Y" | "NET";
export type LaunchStatus = "Go" | "TBD" | "TBC" | "Success" | "Failure" | "Partial Failure" | "Hold" | "In Flight" | "Unknown";

export interface LaunchRecord {
  id: string;
  name: string;
  net: string;
  precision: Precision | null;
  window: [string, string] | null;
  status: LaunchStatus;
  status_text: string | null;
  probability: number | null;
  provider: string | null;
  rocket: string | null;
  mission: string | null;
  mission_type: string | null;
  mission_text: string | null;
  orbit: string | null;
  pad: string | null;
  site: string | null;
  country: string | null;
  lat: number;
  lon: number;
  webcast: string | null;
  info: string | null;
  fail_reason: string | null;
  upcoming: boolean;
}

export interface Launch extends LaunchRecord {
  netMs: number;
}

const PRECISIONS = new Set<string>(["SEC", "MIN", "HR", "DAY", "W", "M", "Q1", "Q2", "Q3", "Q4", "H1", "H2", "Y", "NET"]);
const STATUSES = new Set<string>(["Go", "TBD", "TBC", "Success", "Failure", "Partial Failure", "Hold", "In Flight", "Unknown"]);
const INSTANT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
const MAX_LAUNCHES = 60;
const MAX_TEXT = 500;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** The globe draws a launch from a day before the clock's time to two weeks after it. */
const SHOWN_BEFORE_MS = DAY_MS;
const SHOWN_AFTER_MS = 14 * DAY_MS;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ORDINALS = ["first", "second", "third", "fourth"];

const isText = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= MAX_TEXT;
const isTextOrNull = (v: unknown): boolean => v === null || isText(v);
const isInstant = (v: unknown): v is string => typeof v === "string" && INSTANT.test(v) && Number.isFinite(Date.parse(v));
/** An https link with a host and no credentials, as the job keeps them (src/eoatlas/feeds/outside.py): checked again
 * here, since this is the last step before an href. */
function isHttps(v: unknown): boolean {
  if (v === null) return true;
  if (!isText(v) || /[\u0000-\u001f\u007f]/.test(v)) return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && u.hostname !== "" && u.username === "" && u.password === "";
  } catch {
    return false;
  }
}

function isLaunchRecord(v: unknown): v is LaunchRecord {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  const window = r.window;
  return isText(r.id) && isText(r.name) && isInstant(r.net)
    && (r.precision === null || (typeof r.precision === "string" && PRECISIONS.has(r.precision)))
    && (window === null || (Array.isArray(window) && window.length === 2 && window.every(isInstant)))
    && typeof r.status === "string" && STATUSES.has(r.status)
    && (r.probability === null || (typeof r.probability === "number" && r.probability >= 0 && r.probability <= 100))
    && ["status_text", "provider", "rocket", "mission", "mission_type", "mission_text", "orbit", "pad", "site", "country", "fail_reason"].every((k) => isTextOrNull(r[k]))
    && typeof r.lat === "number" && Math.abs(r.lat) <= 90 && typeof r.lon === "number" && Math.abs(r.lon) <= 180
    && isHttps(r.webcast) && isHttps(r.info) && typeof r.upcoming === "boolean";
}

export const isLaunchRecords = (v: unknown): v is LaunchRecord[] =>
  Array.isArray(v) && v.length <= MAX_LAUNCHES && v.every(isLaunchRecord);

export const decodeLaunches = (records: readonly LaunchRecord[]): Launch[] =>
  records.map((r) => ({ ...r, netMs: Date.parse(r.net) })).sort((a, b) => a.netMs - b.netMs);

export interface Pad {
  /** The pad's mark: "pad-<lat>,<lon>". */
  key: string;
  lat: number;
  lon: number;
  /** Soonest first. */
  launches: Launch[];
}

/** One mark per pad: launches from the same place share it. */
export function padsOf(launches: readonly Launch[]): Pad[] {
  const pads = new Map<string, Pad>();
  for (const l of launches) {
    const key = `pad-${l.lat.toFixed(3)},${l.lon.toFixed(3)}`;
    const pad = pads.get(key) ?? { key, lat: l.lat, lon: l.lon, launches: [] };
    pads.set(key, { ...pad, launches: [...pad.launches, l] });
  }
  return [...pads.values()];
}

export const launchShownAt = (l: Launch, clockMs: number): boolean =>
  l.netMs >= clockMs - SHOWN_BEFORE_MS && l.netMs <= clockMs + SHOWN_AFTER_MS;

const hhmm = (d: Date) => d.toISOString().slice(11, 16);

/** When it is, no more precisely than Launch Library knows it. */
export function whenWords(l: Launch): string {
  const d = new Date(l.netMs);
  const day = formatDate(d);
  switch (l.precision) {
    case "SEC": return `${day}, ${d.toISOString().slice(11, 19)} UTC`;
    case "MIN": return `${day}, ${hhmm(d)} UTC`;
    case "HR": return `${day}, about ${d.toISOString().slice(11, 13)}:00 UTC (to the hour)`;
    case "DAY": return `${day} (the day only)`;
    case "W": return `the week of ${day}`;
    case "M": return `sometime in ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
    case "Q1": case "Q2": case "Q3": case "Q4": return `sometime in the ${ORDINALS[Number(l.precision[1]) - 1]} quarter of ${d.getUTCFullYear()}`;
    case "H1": case "H2": return `sometime in the ${l.precision === "H1" ? "first" : "second"} half of ${d.getUTCFullYear()}`;
    case "Y": return `sometime in ${d.getUTCFullYear()}`;
    default: return `not before ${day}, ${hhmm(d)} UTC`;
  }
}

const PRECISE = new Set<Precision>(["SEC", "MIN", "HR"]);

/** "in 3 h 20 min" or "2.0 days ago", when the time is known to the hour or better; null otherwise. */
export function relativeWords(l: Launch, clockMs: number): string | null {
  if (!l.precision || !PRECISE.has(l.precision)) return null;
  const minutes = Math.round((l.netMs - clockMs) / 60_000);
  const a = Math.abs(minutes);
  const span = a < 60 ? `${a} min` : a < 48 * 60 ? `${Math.floor(a / 60)} h ${a % 60} min` : `${(a / 1440).toFixed(1)} days`;
  return minutes >= 0 ? `in ${span}` : `${span} ago`;
}

/** The status tones the stylesheet draws: a word on green, on red, or quiet. */
export type Tone = "go" | "cancel" | "muted";

const STATUS_WORDS: Record<LaunchStatus, { word: string; tone: Tone }> = {
  Go: { word: "Go for launch", tone: "go" },
  TBC: { word: "Date to be confirmed", tone: "muted" },
  TBD: { word: "Date not yet set", tone: "muted" },
  Success: { word: "Launched", tone: "go" },
  Failure: { word: "Failed", tone: "cancel" },
  "Partial Failure": { word: "Partly failed", tone: "cancel" },
  Hold: { word: "On hold", tone: "muted" },
  "In Flight": { word: "In flight", tone: "go" },
  Unknown: { word: "Status unknown", tone: "muted" },
};

export const statusOf = (l: Launch): { word: string; tone: Tone } => STATUS_WORDS[l.status];
