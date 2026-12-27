// An observed flood extent as the globe and the cards use it: read from floods.json (written by
// src/eoatlas/feeds/floods.py from Copernicus EMS Rapid Mapping's delineation maps) and checked again here, no looser
// than the scheduled workflow checks it. A file with one thing wrong is refused whole. And the rules in time.

import { FLOOD_FILE_TRUSTED_MS, FLOOD_RECENT_MS, FLOOD_SHOWN_FOR_MS } from "../families/clockRules";
import { uniqueIds } from "../feeds/unique";
import { viewHeightM } from "./reach";

/** [lon, lat] vertices, the last the same as the first. */
export type Ring = [number, number][];

export interface FloodArea {
  id: string;
  activation: string;
  activation_name: string | null;
  year: number;
  /** Of the whole activation, not of this area. */
  countries: string[];
  aoi: number;
  aoi_name: string | null;
  product: string;
  /** 0 is the first delineation. */
  monitoring: number;
  imaged: string;
  /** The first image, when there are several. */
  imaged_from: string | null;
  sensors: string[];
  resolutions: string[];
  /** A later map of another kind, which is not drawn. */
  later: { type: "GRA" | "FEP"; imaged: string } | null;
  mapped_ha: number;
  drawn_ha: number;
  patches: number;
  /** How far a mapped edge may be from the outline drawn for it, in metres. */
  within_m: number;
  /** [lon, lat], inside the largest patch. */
  centre: [number, number];
  /** [west, south, east, north]. */
  bbox: [number, number, number, number];
  /** Polygons, each a list of rings: the first its outline, the rest holes. */
  polygons: Ring[][];
}

export interface FloodRecords {
  mirror_built: string;
  window_days: number;
  receded: number;
  undated: number;
  beyond: number;
  unread: string[];
  /** Areas mapped as flooded whose file gives no shape that can be drawn (the envelope's partial says it in words). */
  undrawn: string[];
  areas: FloodArea[];
}

export interface Flood extends FloodArea {
  /** Its centre, as every family's record gives its place. */
  lat: number;
  lon: number;
  imagedMs: number;
  imagedFromMs: number | null;
  /** The height its extent is looked at from. */
  heightM: number;
}

export const MAX_FLOOD_BYTES = 2 * 1024 * 1024;
const MAX_AREAS = 40;
const MAX_AREA_VERTICES = 3_000;
const MAX_AREA_POLYGONS = 600;
const MAX_VERTICES = 60_000;
const MAX_TEXT = 500;
const MAX_LIST = 40;
/** Simplified outlines can cover more than was mapped (floods.py, MOST_DRAWN): past this it is not that flood. */
const DRAWN_GAIN = 1.5;
const DRAWN_SLACK_HA = 0.11;
const MAX_WITHIN_M = 10_000;
const WINDOW_DAYS = 90;
const INSTANT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
const ACTIVATION = /^EMSR\d{3,4}$/;
const AREA_ID = /^EMSR\d{3,4}-\d{1,3}$/;
const PRODUCT = /^DEL_[A-Z0-9_]{1,36}$/;

const isMatch = (v: unknown, pattern: RegExp): v is string => typeof v === "string" && pattern.test(v);
const isText = (v: unknown) => typeof v === "string" && v.length > 0 && v.length <= MAX_TEXT;
const isListOf = (v: unknown, max: number, is: (x: unknown) => boolean): v is unknown[] => Array.isArray(v) && v.length <= max && v.every(is);
const isInstant = (v: unknown): v is string => isMatch(v, INSTANT) && Number.isFinite(Date.parse(v));
const isNumber = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const isCount = (v: unknown, max = Number.MAX_SAFE_INTEGER): v is number => Number.isInteger(v) && isNumber(v, 0, max);
const isLonLat = (p: unknown): p is [number, number] => Array.isArray(p) && p.length === 2 && isNumber(p[0], -180, 180) && isNumber(p[1], -90, 90);
const isRing = (r: unknown): r is Ring =>
  Array.isArray(r) && r.length >= 4 && r.every(isLonLat) && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1];
const isPolygon = (p: unknown): p is Ring[] => Array.isArray(p) && p.length > 0 && p.every(isRing);
const vertices = (polygons: readonly Ring[][]) => polygons.reduce((n, rings) => n + rings.reduce((m, ring) => m + ring.length, 0), 0);
const isShapes = (v: unknown) => isListOf(v, MAX_AREA_POLYGONS, isPolygon) && v.length > 0 && vertices(v as Ring[][]) <= MAX_AREA_VERTICES;
const isBox = (b: unknown) => Array.isArray(b) && b.length === 4 && isLonLat(b.slice(0, 2)) && isLonLat(b.slice(2)) && b[0] <= b[2] && b[1] <= b[3];
const isLater = (v: unknown) => {
  if (v === null) return true;
  const l = v as Record<string, unknown> | undefined;
  return (l?.type === "GRA" || l?.type === "FEP") && isInstant(l.imaged);
};

function isArea(v: unknown): v is FloodArea {
  if (typeof v !== "object" || v === null) return false;
  const a = v as Record<string, unknown>;
  return isMatch(a.activation, ACTIVATION) && isCount(a.aoi, 999) && a.aoi > 0 && isMatch(a.id, AREA_ID) && a.id === `${a.activation}-${a.aoi}`
    && [a.activation_name, a.aoi_name].every((t) => t === null || isText(t))
    && isCount(a.year, 9999) && [a.countries, a.sensors, a.resolutions].every((list) => isListOf(list, MAX_LIST, isText))
    && isMatch(a.product, PRODUCT) && isCount(a.monitoring) && isCount(a.patches) && isCount(a.within_m, MAX_WITHIN_M) && a.within_m > 0
    && isInstant(a.imaged) && (a.imaged_from === null || (isInstant(a.imaged_from) && a.imaged_from < a.imaged))
    && isLater(a.later)
    && isNumber(a.mapped_ha, 0, Number.MAX_VALUE) && isNumber(a.drawn_ha, 0, DRAWN_GAIN * a.mapped_ha + DRAWN_SLACK_HA)
    && isLonLat(a.centre) && isBox(a.bbox) && isShapes(a.polygons);
}

export function isFloodRecords(v: unknown): v is FloodRecords {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  if (!isListOf(r.areas, MAX_AREAS, isArea)) return false;
  const areas = r.areas as FloodArea[];
  return isInstant(r.mirror_built) && r.window_days === WINDOW_DAYS && [r.receded, r.undated, r.beyond].every((n) => isCount(n))
    && isListOf(r.unread, Number.MAX_SAFE_INTEGER, (a) => isMatch(a, ACTIVATION))
    && isListOf(r.undrawn, MAX_LIST, (id) => isMatch(id, AREA_ID))
    && uniqueIds(areas.map((a) => a.id)) && areas.reduce((n, a) => n + vertices(a.polygons), 0) <= MAX_VERTICES;
}

/** No image later than the time the file is true for (the records alone do not say it, so it is checked beside them). */
export const imagedByThen = (areas: readonly FloodArea[], trueAtMs: number): boolean => areas.every((a) => Date.parse(a.imaged) <= trueAtMs);

/** As the page uses them, the newest image first. */
export const decodeFloods = (areas: readonly FloodArea[]): Flood[] => areas.map((a) => ({
  ...a,
  lon: a.centre[0],
  lat: a.centre[1],
  imagedMs: Date.parse(a.imaged),
  imagedFromMs: a.imaged_from ? Date.parse(a.imaged_from) : null,
  heightM: viewHeightM(a.bbox),
})).sort((a, b) => b.imagedMs - a.imagedMs);

export const floodShownAt = (f: { imagedMs: number }, trueAtMs: number, clockMs: number): boolean =>
  clockMs >= f.imagedMs && clockMs <= f.imagedMs + FLOOD_SHOWN_FOR_MS && clockMs <= trueAtMs + FLOOD_FILE_TRUSTED_MS;

/** By the wall clock, as every age here is. */
export const floodRecent = (f: { imagedMs: number }, nowMs: number): boolean => nowMs - f.imagedMs <= FLOOD_RECENT_MS;
