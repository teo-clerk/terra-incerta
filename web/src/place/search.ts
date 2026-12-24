// Place search without a server: Natural Earth's populated places ship with the site (data/places.json, written by
// `eoatlas-places`), so nothing the visitor types leaves the browser. The same index names a clicked point.

import { distanceKm } from "../satellites/orbit";

export type PlaceRow = [name: string, country: string, lat: number, lon: number, population: number];

export interface PlaceIndex {
  source: string;
  licence: string;
  places: PlaceRow[];
}

export interface PlaceHit {
  name: string;
  country: string;
  lat: number;
  lon: number;
  population: number;
}

const MIN_QUERY = 2;
const DEFAULT_LIMIT = 8;
/** Closer than this, a clicked point is "near" the town; farther, it is named by its coordinates. */
const NEAR_KM = 15;
const DESCRIBE_RADIUS_KM = 150;

const isRow = (r: unknown): r is PlaceRow =>
  Array.isArray(r) && r.length === 5 && typeof r[0] === "string" && typeof r[1] === "string" &&
  [r[2], r[3], r[4]].every((n) => typeof n === "number" && Number.isFinite(n));

export const isPlaceIndex = (v: unknown): v is PlaceIndex =>
  typeof v === "object" && v !== null && Array.isArray((v as PlaceIndex).places) && (v as PlaceIndex).places.every(isRow);

/** Lower case, no accents, punctuation as spaces: "São-Paulo" and "sao paulo" are the same search. */
export function normalise(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

const prepared = new WeakMap<PlaceIndex, { names: string[]; countries: string[] }>();
function prepare(index: PlaceIndex) {
  let p = prepared.get(index);
  if (!p) {
    p = { names: index.places.map((r) => normalise(r[0])), countries: index.places.map((r) => normalise(r[1])) };
    prepared.set(index, p);
  }
  return p;
}

const hit = (r: PlaceRow): PlaceHit => ({ name: r[0], country: r[1], lat: r[2], lon: r[3], population: r[4] });

/** Name prefixes first, then a word of the name, then anywhere in it; within each, the larger place first (the
 * index is sorted by population). Text after a comma narrows by country: "naples, united". */
export function searchPlaces(index: PlaceIndex, query: string, limit = DEFAULT_LIMIT): PlaceHit[] {
  const [namePart, countryPart = ""] = query.split(",", 2);
  const q = normalise(namePart);
  const c = normalise(countryPart);
  if (q.length < MIN_QUERY) return [];
  const { names, countries } = prepare(index);
  const buckets: PlaceHit[][] = [[], [], []];
  for (let i = 0; i < names.length; i++) {
    if (c && !countries[i].startsWith(c)) continue;
    const n = names[i];
    const rank = n.startsWith(q) ? 0 : n.includes(` ${q}`) ? 1 : n.includes(q) ? 2 : -1;
    if (rank >= 0 && buckets[rank].length < limit) buckets[rank].push(hit(index.places[i]));
  }
  return buckets.flat().slice(0, limit);
}

/** The nearest indexed place within ``maxKm``, with its distance. */
export function nearestPlace(index: PlaceIndex, lat: number, lon: number, maxKm: number): (PlaceHit & { km: number }) | null {
  let best: PlaceRow | null = null;
  let bestKm = maxKm;
  const here = { lat, lon, heightKm: 0 };
  for (const r of index.places) {
    if (Math.abs(r[2] - lat) > maxKm / 100) continue; // a degree of latitude is 111 km: skip the obviously far
    const km = distanceKm(here, { lat: r[2], lon: r[3], heightKm: 0 });
    if (km <= bestKm) { best = r; bestKm = km; }
  }
  return best ? { ...hit(best), km: bestKm } : null;
}

/** 41.90° N, 12.50° E: two decimals, with the hemisphere instead of a sign. */
export const hemi = (value: number, pos: string, neg: string): string => `${Math.abs(value).toFixed(2)}° ${value >= 0 ? pos : neg}`;

/** A title for a clicked point that claims no more than the index knows: "Near Frascati" only when it is close. */
export function describePoint(index: PlaceIndex | null, lat: number, lon: number): { title: string; sub: string } {
  const coords = `${hemi(lat, "N", "S")} ${hemi(lon, "E", "W")}`;
  const near = index ? nearestPlace(index, lat, lon, DESCRIBE_RADIUS_KM) : null;
  if (!near) return index ? { title: "Far from any town", sub: `No town in the index within ${DESCRIBE_RADIUS_KM} km` } : { title: coords, sub: "" };
  const km = Math.max(1, Math.round(near.km));
  if (near.km <= NEAR_KM) return { title: `Near ${near.name}`, sub: `${near.country} · ${km} km from the town centre` };
  return { title: `${km} km from ${near.name}`, sub: near.country };
}
