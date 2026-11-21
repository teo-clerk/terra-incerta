// The USGS earthquake feed: every earthquake of magnitude 4.5 or more worldwide in the past seven days, refreshed
// by USGS every few minutes (https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php).

import { finite, isObject, lonLat, magnitudeOf, MAX_EVENTS, sourceOf, timeOf, titleOf } from "./guards";
import { EVENT_ID, type EarthEvent } from "./types";

export const USGS_URL = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson";
export const USGS_WINDOW_DAYS = 7;
export const USGS_MIN_MAGNITUDE = 4.5;

function quake(f: unknown): EarthEvent | null {
  if (!isObject(f) || typeof f.id !== "string" || !isObject(f.properties) || !isObject(f.geometry)) return null;
  const p = f.properties;
  const c = Array.isArray(f.geometry.coordinates) ? f.geometry.coordinates : [];
  const id = `usgs-${f.id}`;
  const at = timeOf(p.time);
  const where = lonLat(c[0], c[1]);
  const magnitude = magnitudeOf(p.mag, p.magType);
  if (p.type !== "earthquake" || !EVENT_ID.test(id) || at === null || !where || !magnitude) return null;
  // "M 4.8 - 153 km NW of Kavieng": the dash reads as a minus sign next to a number.
  const title = titleOf(typeof p.title === "string" ? p.title.replace(/^(M [\d.]+) - /, "$1, ") : `M ${magnitude.value}`);
  if (!title) return null;
  const page = sourceOf("USGS Earthquake Hazards Program", p.url);
  return {
    id, feed: "USGS", kind: "quake", title,
    reports: [{ at, ...where, magnitude }],
    sources: page ? [page] : [],
    depthKm: finite(c[2]) ? c[2] : null,
    tsunami: p.tsunami === 1,
  };
}

/** The earthquakes in a USGS GeoJSON summary and when USGS generated it; throws if there is no feature list. */
export function parseUsgs(body: unknown): { events: EarthEvent[]; generated: number | null } {
  if (!isObject(body) || !Array.isArray(body.features)) throw new Error("USGS did not send an earthquake list");
  const generated = isObject(body.metadata) ? timeOf(body.metadata.generated) : null;
  return { events: body.features.slice(0, MAX_EVENTS).map(quake).filter((e): e is EarthEvent => e !== null), generated };
}
