// Small checks shared by the feed readers. Every value from a feed is untrusted: anything that does not check out
// drops the one report or event it belongs to, never the whole feed.

import { cleanName } from "../globe/selection";
import { safeHref } from "../ui/OriginBadge";
import type { EventSource, Magnitude } from "./types";

/** More events than this from one feed is not a feed this page was built for: the rest are not drawn. */
export const MAX_EVENTS = 600;
/** The longest real track (an iceberg drifting for years) has under 200 reports. */
export const MAX_REPORTS = 500;
export const MAX_SOURCES = 10;
const MAX_UNIT = 16;
const MAX_URL = 500;
/** Reports outside 1900–2100 are not dates any feed means. */
const EARLIEST_MS = Date.UTC(1900, 0, 1);
const LATEST_MS = Date.UTC(2100, 0, 1);

/** A key the feed sent, looked up only among a table's own entries (never "constructor" or "__proto__"). */
export const own = <T>(table: Readonly<Record<string, T>>, key: unknown): T | undefined =>
  typeof key === "string" && Object.hasOwn(table, key) ? table[key] : undefined;

export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
export const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function lonLat(lon: unknown, lat: unknown): { lat: number; lon: number } | null {
  if (!finite(lon) || !finite(lat) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

export function timeOf(v: unknown): number | null {
  const t = typeof v === "string" ? Date.parse(v) : finite(v) ? v : Number.NaN;
  return Number.isFinite(t) && t >= EARLIEST_MS && t <= LATEST_MS ? t : null;
}

export function magnitudeOf(value: unknown, unit: unknown): Magnitude | null {
  if (!finite(value) || value < 0) return null;
  return { value, unit: typeof unit === "string" ? cleanName(unit).slice(0, MAX_UNIT) : "" };
}

export function titleOf(v: unknown): string | null {
  return typeof v === "string" ? cleanName(v) || null : null;
}

/** A source link: https only, no user name or password in it (https://nasa.gov@elsewhere goes elsewhere), and a
 * name cleaned like any other text from a feed. */
export function sourceOf(name: string, url: unknown): EventSource | null {
  const href = typeof url === "string" && url.length <= MAX_URL ? safeHref(url) : null;
  const label = cleanName(name);
  if (!href || !label) return null;
  const parsed = new URL(href);
  return parsed.username || parsed.password ? null : { name: label, url: href };
}
