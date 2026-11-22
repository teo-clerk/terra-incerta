// Idea from God's Eye View: src/layers/cyclones/source.js
// A tropical cyclone as the globe and the cards use it (fusion phase 4, stages 4 and 5): read from cyclones-gdacs.json
// or cyclones-nhc.json (src/eoatlas/feeds/gdacs.py, nhc.py: one record shape) and checked again here; where it is at
// the clock's time, which part of its track and forecast existed then, and its cone's ink by the forecast's age.

import { stormKey } from "../events/match";
import { cleanName } from "../globe/selection";
import { greatCircleKm } from "../events/track";
import { isHttpsOrNull } from "../feeds/links";
import { CYCLONE_TRACKLESS_WITHIN_MS } from "../families/clockRules";
import { hasUniqueIds } from "../feeds/unique";
import { uncertaintyInk } from "../uncertainty/ink";

export interface CyclonePoint {
  at: string;
  lon: number;
  lat: number;
  class: string | null;
}

export interface CycloneRecord {
  id: string;
  name: string;
  title: string | null;
  alert: "green" | "orange" | "red" | null;
  countries: string | null;
  agency: string | null;
  lat: number;
  lon: number;
  max_wind_kmh: number | null;
  severity: string | null;
  issued: string | null;
  track: CyclonePoint[];
  forecast: CyclonePoint[];
  /** Polygons, each a list of rings of [lon, lat] vertices: where the centre is expected about two times in three. */
  cone: number[][][][] | null;
  report: string | null;
}

export type CycloneSource = "GDACS" | "NHC";

export interface Cyclone extends CycloneRecord {
  source: CycloneSource;
  /** The name as EONET's storm titles hold it ("XAVIER-26" → "xavier"); null if it is a number or a class word. */
  key: string | null;
  issuedMs: number | null;
  trackMs: number[];
  forecastMs: number[];
}

const MAX_CYCLONES = 40;
const MAX_POINTS = 80;
const MAX_CONE_VERTICES = 2_000;
const MAX_TEXT = 200;
const INSTANT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
const ID = /^[A-Za-z0-9_.:-]{1,64}$/;
const ALERTS = new Set(["green", "orange", "red"]);
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const KMH_PER_KN = 1.852;

const isText = (v: unknown, max = MAX_TEXT) => typeof v === "string" && v.length > 0 && v.length <= max;
const isTextOrNull = (v: unknown) => v === null || isText(v);
const isInstant = (v: unknown): v is string => typeof v === "string" && INSTANT.test(v) && Number.isFinite(Date.parse(v));
const isLonLat = (lon: unknown, lat: unknown) => typeof lon === "number" && typeof lat === "number" && Math.abs(lon) <= 180 && Math.abs(lat) <= 90;
const isPoint = (p: unknown): p is CyclonePoint => {
  if (typeof p !== "object" || p === null) return false;
  const q = p as Record<string, unknown>;
  return isInstant(q.at) && isLonLat(q.lon, q.lat) && (q.class === null || isText(q.class, 6));
};
const isRing = (r: unknown) => Array.isArray(r) && r.length >= 4 && r.every((v) => Array.isArray(v) && v.length === 2 && isLonLat(v[0], v[1]))
  && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1];

function isCone(v: unknown): boolean {
  if (v === null) return true;
  if (!Array.isArray(v) || v.length === 0 || !v.every((rings) => Array.isArray(rings) && rings.length > 0 && rings.every(isRing))) return false;
  return (v as number[][][][]).reduce((n, rings) => n + rings.reduce((m, ring) => m + ring.length, 0), 0) <= MAX_CONE_VERTICES;
}

function isCycloneRecord(v: unknown): v is CycloneRecord {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  const points = [r.track, r.forecast];
  if (!points.every((list) => Array.isArray(list) && list.length <= MAX_POINTS && list.every(isPoint))) return false;
  const times = [...(r.track as CyclonePoint[]), ...(r.forecast as CyclonePoint[])].map((p) => Date.parse(p.at));
  return typeof r.id === "string" && ID.test(r.id) && isText(r.name, 40) && isTextOrNull(r.title)
    && (r.alert === null || (typeof r.alert === "string" && ALERTS.has(r.alert)))
    && isTextOrNull(r.countries) && isTextOrNull(r.agency) && isTextOrNull(r.severity) && isLonLat(r.lon, r.lat)
    && (r.max_wind_kmh === null || (typeof r.max_wind_kmh === "number" && r.max_wind_kmh > 0 && r.max_wind_kmh < 500))
    && (r.issued === null || isInstant(r.issued)) && times.every((t, i) => i === 0 || t > times[i - 1])
    && isCone(r.cone) && isHttpsOrNull(r.report);
}

export const isCycloneRecords = (v: unknown): v is CycloneRecord[] =>
  Array.isArray(v) && v.length <= MAX_CYCLONES && v.every(isCycloneRecord) && hasUniqueIds(v);

/** The file's words as they will be printed (chapters, cards, names on the globe): control and direction-override
 * characters gone, whitespace collapsed, no longer than the file may hold (a name, 80 characters; selection.ts cleanName);
 * the file is checked, not trusted. */
const words = (v: string | null): string | null => (v === null ? null : cleanName(v, MAX_TEXT) || null);

export const decodeCyclones = (records: readonly CycloneRecord[], source: CycloneSource): Cyclone[] => records.map((r) => ({
  ...r, name: cleanName(r.name) || r.id, title: words(r.title), countries: words(r.countries), agency: words(r.agency), severity: words(r.severity),
  source, key: stormKey(cleanName(r.name)), issuedMs: r.issued ? Date.parse(r.issued) : null,
  trackMs: r.track.map((p) => Date.parse(p.at)), forecastMs: r.forecast.map((p) => Date.parse(p.at)),
}));

const TRACKLESS_WITHIN_MS = CYCLONE_TRACKLESS_WITHIN_MS;

/** From its first track point to its last forecast point; with no forecast, until a day after its file's time (a storm
 * in the file is active then, so it does not vanish after its last analysed point); with nothing at all, within a day
 * of its file's time. */
export function cycloneShownAt(c: Cyclone, ms: number, fileTrueAtMs: number): boolean {
  const times = [...c.trackMs, ...c.forecastMs];
  if (times.length === 0) return Math.abs(ms - fileTrueAtMs) <= TRACKLESS_WITHIN_MS;
  const end = c.forecastMs.length > 0 ? times[times.length - 1] : Math.max(times[times.length - 1], fileTrueAtMs + TRACKLESS_WITHIN_MS);
  return ms >= times[0] && ms <= end;
}

/** Longitude b moved by whole turns to within 180° of a, so a step across the date line is short. */
const near = (a: number, b: number) => b + 360 * Math.round((a - b) / 360);
const wrap = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;

/** Where its centre is drawn: on its track up to the last analysed point, then held there (a forecast is not a place). */
export function positionAt(c: Cyclone, ms: number): { lon: number; lat: number } {
  const t = c.trackMs;
  if (t.length === 0) return { lon: c.lon, lat: c.lat };
  if (ms <= t[0]) return { lon: c.track[0].lon, lat: c.track[0].lat };
  for (let i = 1; i < t.length; i++) {
    if (ms > t[i]) continue;
    const f = (ms - t[i - 1]) / (t[i] - t[i - 1]);
    const a = c.track[i - 1], b = c.track[i];
    return { lon: wrap(a.lon + f * (near(a.lon, b.lon) - a.lon)), lat: a.lat + f * (b.lat - a.lat) };
  }
  const last = c.track[c.track.length - 1];
  return { lon: last.lon, lat: last.lat };
}

/** The track as it was known at the clock's time: its points up to then, and the centre at that moment. */
export function trackUpTo(c: Cyclone, ms: number): { lon: number; lat: number }[] {
  const before = c.track.filter((_, i) => c.trackMs[i] <= ms).map((p) => ({ lon: p.lon, lat: p.lat }));
  const last = c.trackMs[c.trackMs.length - 1];
  return last !== undefined && ms < last && ms > c.trackMs[0] ? [...before, positionAt(c, ms)] : before;
}

/** A forecast is drawn from its issue (before, it had not been made) to its last point. */
export const forecastShownAt = (c: Cyclone, ms: number): boolean =>
  c.issuedMs !== null && c.forecastMs.length > 0 && ms >= c.issuedMs && ms <= c.forecastMs[c.forecastMs.length - 1];

/** The shared uncertainty ink (uncertainty/ink.ts): an unmeasured position fading as the forecast ages. */
export const coneAlpha = (c: Cyclone, ms: number): number =>
  c.issuedMs === null ? 0 : uncertaintyInk({ kind: "unmeasured", ageDays: (ms - c.issuedMs) / DAY_MS }).alpha;

const CLASS_WORDS: Readonly<Record<string, string>> = {
  TD: "tropical depression", TS: "tropical storm", HU: "hurricane strength", MH: "major hurricane", TY: "typhoon",
  STY: "super typhoon", STD: "subtropical depression", STS: "subtropical storm", PTC: "potential tropical cyclone",
  EX: "post-tropical", LO: "remnant low",
};

export const classWords = (cls: string | null): string => (cls ? CLASS_WORDS[cls] ?? cls : "strength not stated");

export const windWords = (kmh: number): string => `winds up to ${Math.round(kmh)} km/h (${Math.round(kmh / KMH_PER_KN)} kn)`;

/** Two sources' records are one storm when their names agree and they are this close at the same moment. */
const SAME_STORM_KM = 500;
const atPlace = (p: { lat: number; lon: number }) => ({ at: 0, lat: p.lat, lon: p.lon, magnitude: null });

/** Where each was at GDACS's latest point (GDACS can be a day older than NHC, and a storm moves far in a day). */
function sameStorm(n: Cyclone, g: Cyclone): boolean {
  if (n.key === null || n.key !== g.key) return false;
  const gLast = g.track.at(-1);
  const gAt = gLast ? { lat: gLast.lat, lon: gLast.lon } : { lat: g.lat, lon: g.lon };
  const nAt = gLast ? positionAt(n, g.trackMs[g.trackMs.length - 1]) : n.track.at(-1) ?? { lat: n.lat, lon: n.lon };
  return greatCircleKm(atPlace(nAt), atPlace(gAt)) <= SAME_STORM_KM;
}

/** NHC's record of a storm replaces GDACS's: the official forecaster, every six hours rather than once a day. */
export function preferNhc(cyclones: readonly Cyclone[]): Cyclone[] {
  const nhc = cyclones.filter((c) => c.source === "NHC");
  return cyclones.filter((c) => c.source === "NHC" || !nhc.some((n) => sameStorm(n, c)));
}

/** "XAVIER-26" → "Xavier"; NHC's names are already words. */
export const displayName = (c: Cyclone): string => {
  const bare = c.name.replace(/-\d{2}$/, "");
  return bare.charAt(0).toUpperCase() + bare.slice(1).toLowerCase();
};
