// The globe's own names and borders (data/basemap.json, written by `eoatlas-basemap` from Natural Earth): which
// names are worth printing at a given height, and where, so the map reads like a map at every zoom without a
// single tile from a server that might fail.

export type LabelKind = "sea" | "country" | "city";

export interface Basemap {
  source: string;
  licence: string;
  scale: number;
  borders: number[][];
  coastlines: number[][];
  /** [name, lon, lat, rank] */
  countries: [string, number, number, number][];
  /** [name, lon, lat, rank] */
  seas: [string, number, number, number][];
}

export interface LabelCandidate {
  id: string;
  text: string;
  kind: LabelKind;
  /** Lower is placed first. */
  priority: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Box = { x: number; y: number; w: number; h: number };

export const MAX_LABELS = 70;
const GAP_PX = 6;

const isInts = (a: unknown): a is number[] => Array.isArray(a) && a.length >= 4 && a.length % 2 === 0 && a.every(Number.isInteger);
const isLabelRow = (r: unknown): r is [string, number, number, number] =>
  Array.isArray(r) && r.length === 4 && typeof r[0] === "string" && [r[1], r[2], r[3]].every((n) => typeof n === "number" && Number.isFinite(n));

export function isBasemap(v: unknown): v is Basemap {
  if (typeof v !== "object" || v === null) return false;
  const b = v as Record<string, unknown>;
  return typeof b.scale === "number" && b.scale > 0 &&
    Array.isArray(b.borders) && b.borders.every(isInts) && Array.isArray(b.coastlines) && b.coastlines.every(isInts) &&
    Array.isArray(b.countries) && b.countries.every(isLabelRow) && Array.isArray(b.seas) && b.seas.every(isLabelRow);
}

/** [lon0, lat0, lon1, lat1, …] in degrees from the delta-encoded integers. */
export function decodeLine(encoded: readonly number[], scale: number): number[] {
  const out: number[] = [];
  let lon = 0, lat = 0;
  for (let i = 0; i < encoded.length; i += 2) {
    lon += encoded[i];
    lat += encoded[i + 1];
    out.push(lon / scale, lat / scale);
  }
  return out;
}

/** City population needed to be named at each camera height (km): megacities from orbit, villages close in. */
const CITY_STEPS: [number, number][] = [[9_000, 10e6], [5_000, 5e6], [2_500, 2e6], [1_200, 7e5], [500, 2e5], [200, 5e4], [0, 0]];

/** ``value`` is a rank for seas and countries (1 = most prominent) and a population for cities. */
export function eligible(kind: LabelKind, value: number, heightKm: number): boolean {
  if (kind === "sea") {
    if (value <= 1) return heightKm >= 2_500;
    if (value <= 2) return heightKm >= 800;
    return heightKm >= 250 && heightKm <= 6_000;
  }
  if (kind === "country") {
    if (heightKm < 400 || heightKm > 16_000) return false;
    const maxRank = heightKm > 9_000 ? 2 : heightKm > 5_000 ? 4 : heightKm > 2_500 ? 6 : 10;
    return value <= maxRank;
  }
  const step = CITY_STEPS.find(([h]) => heightKm > h) ?? CITY_STEPS[CITY_STEPS.length - 1];
  return value >= step[1];
}

const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.w + GAP_PX && b.x < a.x + a.w + GAP_PX && a.y < b.y + b.h + GAP_PX && b.y < a.y + a.h + GAP_PX;

/** Greedy placement, highest priority first: a name is printed only if it fits in the window and touches no name
 * already placed and no box already taken. Candidates are centred on (x, y). */
export function chooseLabels(candidates: readonly LabelCandidate[], width: number, height: number, taken: readonly Box[]): string[] {
  const placed: Box[] = [...taken];
  const out: string[] = [];
  for (const c of [...candidates].sort((a, b) => a.priority - b.priority)) {
    if (out.length >= MAX_LABELS) break;
    const box = { x: c.x - c.w / 2, y: c.y - c.h / 2, w: c.w, h: c.h };
    if (box.x < 0 || box.y < 0 || box.x + box.w > width || box.y + box.h > height) continue;
    if (placed.some((p) => overlaps(box, p))) continue;
    placed.push(box);
    out.push(c.id);
  }
  return out;
}
