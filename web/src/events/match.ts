// Which EONET event a new record describes (fusion phase 4, docs/plans/2026-11-fusion-phase4.md): a cyclone from GDACS
// or NHC, a perimeter from NIFC or a fire from FIRMS that is the same event as one EONET already lists enriches that
// event's card and is drawn on its mark, rather than becoming a second mark a few kilometres away.

import { greatCircleKm, latestReport } from "./track";
import type { EarthEvent, Report } from "./types";

/** A storm's reports and the forecaster's positions can differ by a few hundred km (a day's motion at worst). */
const STORM_MATCH_KM = 500;
/** A wildfire's report is a point the agencies chose; its perimeter or detections lie around it. */
const FIRE_MATCH_KM = 10;
const KM_PER_DEG_LAT = 110.574;
const KM_PER_DEG_LON_AT_EQUATOR = 111.32;
const RAD = Math.PI / 180;

/** Words that say what kind of storm it is, not which one. */
const CLASS_WORDS = new Set([
  "super", "severe", "very", "intense", "tropical", "subtropical", "post-tropical", "extratropical", "potential",
  "remnants", "of", "cyclone", "cyclonic", "storm", "depression", "hurricane", "typhoon", "low", "disturbance",
]);

/** A cyclone's own name, lower case, without its class and the year GDACS adds ("XAVIER-26" → "xavier"); null when
 * the name is only a number, which says nothing a title could be matched by. */
export function stormKey(name: string): string | null {
  const words = name.toLowerCase().replace(/-\d{2}$/, "").split(/\s+/).filter((w) => w && !CLASS_WORDS.has(w));
  const key = words.join(" ");
  return /[a-z]/.test(key) ? key : null;
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const namedIn = (key: string, title: string): boolean => new RegExp(`(^|[^a-z])${escape(key)}([^a-z]|$)`).test(title.toLowerCase());

function nearest(events: readonly EarthEvent[], kind: EarthEvent["kind"], within: number, distance: (r: Report) => number,
  also: (e: EarthEvent) => boolean = () => true): string | null {
  let best: { id: string; km: number } | null = null;
  for (const e of events) {
    if (e.kind !== kind || !also(e)) continue;
    const km = distance(latestReport(e));
    if (km <= within && (!best || km < best.km)) best = { id: e.id, km };
  }
  return best?.id ?? null;
}

const at = (lat: number, lon: number): Report => ({ at: 0, lat, lon, magnitude: null });

/** The EONET storm a cyclone is: its name in the storm's title, and its latest position near the storm's. */
export function matchStorm(c: { name: string; lat: number; lon: number }, events: readonly EarthEvent[]): string | null {
  const key = stormKey(c.name);
  if (!key) return null;
  return nearest(events, "storm", STORM_MATCH_KM, (r) => greatCircleKm(r, at(c.lat, c.lon)), (e) => namedIn(key, e.title));
}

/** The EONET wildfire a fire's detections belong to: within 10 km of the wildfire's latest report. */
export function matchFire(p: { lat: number; lon: number }, events: readonly EarthEvent[]): string | null {
  return nearest(events, "fire", FIRE_MATCH_KM, (r) => greatCircleKm(r, at(p.lat, p.lon)));
}

type Ring = readonly (readonly number[])[];

/** Inside a ring of [lon, lat] vertices (even-odd rule). */
/** A vertex's longitude moved by whole turns to within 180° of the point's, so a ring across the date line is whole. */
const nearLon = (lon: number, x: number) => x + 360 * Math.round((lon - x) / 360);

function inside(ring: Ring, lon: number, lat: number): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = nearLon(lon, ring[i][0]), yi = ring[i][1], xj = nearLon(lon, ring[j][0]), yj = ring[j][1];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** From a point to a ring's edges, km, on a flat map centred on the point: within 10 km the error is far below one. */
function kmToEdge(ring: Ring, lon: number, lat: number): number {
  const kx = KM_PER_DEG_LON_AT_EQUATOR * Math.cos(lat * RAD);
  let best = Number.POSITIVE_INFINITY;
  for (let i = 1; i < ring.length; i++) {
    const ax = (nearLon(lon, ring[i - 1][0]) - lon) * kx, ay = (ring[i - 1][1] - lat) * KM_PER_DEG_LAT;
    const bx = (nearLon(lon, ring[i][0]) - lon) * kx, by = (ring[i][1] - lat) * KM_PER_DEG_LAT;
    const dx = bx - ax, dy = by - ay;
    const t = dx === 0 && dy === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

/** The EONET wildfire a perimeter maps: its latest report inside one of the perimeter's rings or within 10 km of one. */
export function matchPerimeter(rings: readonly Ring[], events: readonly EarthEvent[]): string | null {
  return nearest(events, "fire", FIRE_MATCH_KM,
    (r) => (rings.some((ring) => inside(ring, r.lon, r.lat)) ? 0 : Math.min(...rings.map((ring) => kmToEdge(ring, r.lon, r.lat)))));
}
