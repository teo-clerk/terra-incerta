// A mapped wildfire perimeter as the globe and the cards use it (fusion phase 4, stage 2): read from perimeters.json
// (written by src/eoatlas/feeds/perimeters.py from NIFC's WFIGS service) and checked again here; its area in hectares
// (the polygon's own mapped area first, the incident's reported size otherwise) and its containment in words.

import { PERIMETER_SHOWN_WITHIN_MS } from "../families/clockRules";
import { hasUniqueIds } from "../feeds/unique";
import { formatDate } from "../lib/format";

type Ring = number[][];

export interface PerimeterRecord {
  id: string;
  name: string | null;
  acres: number | null;
  mapped_acres: number | null;
  contained: number | null;
  state: string | null;
  kind: "WF" | "RX" | "CX" | null;
  discovered: string | null;
  updated: string | null;
  cause: string | null;
  personnel: number | null;
  complex: string | null;
  /** [lon, lat]: where its mark sits, and its place when it is too small to outline. */
  centre: [number, number];
  /** Polygons, each a list of rings ([lon, lat] vertices), the first its outline; empty when too small to outline. */
  polygons: Ring[][];
}

export interface Perimeter extends PerimeterRecord {
  /** Its centre, as every family's record gives its place. */
  lat: number;
  lon: number;
  rings: Ring[];
  hectares: number | null;
  /** The incident's own reported size, when the outline here is much smaller (a complex's small outline, say). */
  reportedHectares: number | null;
  updatedMs: number | null;
  discoveredMs: number | null;
}

const MAX_PERIMETERS = 400;
const MAX_VERTICES = 2_000;
const MAX_TEXT = 500;
const HECTARES_PER_ACRE = 0.40468564;
const HECTARES_PER_KM2 = 100;
/** Above this a fire is given in square kilometres. */
const KM2_FROM_HA = 10_000;
const INSTANT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
const SHOWN_WITHIN_MS = PERIMETER_SHOWN_WITHIN_MS;
const KINDS = new Set(["WF", "RX", "CX"]);
/** The reported size is told beside the mapped one when it is more than this many times larger. */
const REPORTED_DIFFERS = 2;

const isTextOrNull = (v: unknown) => v === null || (typeof v === "string" && v.length > 0 && v.length <= MAX_TEXT);
const isInstantOrNull = (v: unknown) => v === null || (typeof v === "string" && INSTANT.test(v) && Number.isFinite(Date.parse(v)));
const isCount = (v: unknown, max: number) => v === null || (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max);
const isLonLat = (p: unknown): p is [number, number] =>
  Array.isArray(p) && p.length === 2 && typeof p[0] === "number" && typeof p[1] === "number" && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
const isRing = (r: unknown): r is Ring =>
  Array.isArray(r) && r.length >= 4 && r.every(isLonLat) && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1];

function isPerimeterRecord(v: unknown): v is PerimeterRecord {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  const polygons = r.polygons;
  if (!Array.isArray(polygons) || !polygons.every((rings) => Array.isArray(rings) && rings.length > 0 && rings.every(isRing))) return false;
  const vertices = (polygons as Ring[][]).reduce((n, rings) => n + rings.reduce((m, ring) => m + ring.length, 0), 0);
  return typeof r.id === "string" && /^[A-Za-z0-9_.:-]{1,64}$/.test(r.id)
    && vertices <= MAX_VERTICES && isLonLat(r.centre)
    && ["name", "state", "cause", "complex"].every((k) => isTextOrNull(r[k]))
    && isCount(r.acres, 1e8) && isCount(r.mapped_acres, 1e8) && isCount(r.contained, 100) && isCount(r.personnel, 1e5)
    && (r.kind === null || (typeof r.kind === "string" && KINDS.has(r.kind)))
    && isInstantOrNull(r.discovered) && isInstantOrNull(r.updated);
}

export const isPerimeterRecords = (v: unknown): v is PerimeterRecord[] =>
  Array.isArray(v) && v.length <= MAX_PERIMETERS && v.every(isPerimeterRecord) && hasUniqueIds(v);

export const decodePerimeters = (records: readonly PerimeterRecord[]): Perimeter[] => records.map((r) => {
  // A mapped area of 0 means "not mapped", not an empty fire.
  const mapped = r.mapped_acres !== null && r.mapped_acres > 0 ? r.mapped_acres : null;
  const acres = mapped ?? r.acres;
  const reported = mapped !== null && r.acres !== null && r.acres > REPORTED_DIFFERS * mapped ? r.acres : null;
  return {
    ...r,
    lat: r.centre[1],
    lon: r.centre[0],
    rings: r.polygons.flat(),
    hectares: acres === null ? null : acres * HECTARES_PER_ACRE,
    reportedHectares: reported === null ? null : reported * HECTARES_PER_ACRE,
    updatedMs: r.updated ? Date.parse(r.updated) : null,
    discoveredMs: r.discovered ? Date.parse(r.discovered) : null,
  };
});

export const perimeterShownAt = (p: Perimeter, fileTrueAtMs: number, clockMs: number): boolean =>
  Math.abs(clockMs - fileTrueAtMs) <= SHOWN_WITHIN_MS && (p.discoveredMs === null || clockMs >= p.discoveredMs);

export function areaWords(hectares: number | null): string {
  if (hectares === null) return "an area not reported";
  return hectares < KM2_FROM_HA ? `${Math.round(hectares).toLocaleString("en-GB")} ha` : `${Math.round(hectares / HECTARES_PER_KM2).toLocaleString("en-GB")} km²`;
}

const KIND_WORDS = { WF: "Wildfire", RX: "Prescribed burn", CX: "Complex of fires" } as const;
export const kindWords = (p: Perimeter): string => (p.kind ? KIND_WORDS[p.kind] : "Fire");

/** "202 ha", or "12 ha outlined of 811 km² reported" when the outline is a small part of the incident. */
export const areaSentence = (p: Perimeter): string =>
  p.reportedHectares === null ? areaWords(p.hectares) : `${areaWords(p.hectares)} outlined of ${areaWords(p.reportedHectares)} reported`;

/** "Mapped 21 Nov 2026, 18:00 UTC: 202 ha, 40 % contained." */
export function perimeterSummary(p: Perimeter): string {
  const contained = p.contained === null ? "containment not reported" : `${p.contained} % contained`;
  if (p.updatedMs === null) return `${areaSentence(p)}; ${contained}.`;
  const d = new Date(p.updatedMs);
  return `Mapped ${formatDate(d)}, ${d.toISOString().slice(11, 16)} UTC: ${areaSentence(p)}, ${contained}.`;
}
