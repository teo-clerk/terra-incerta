// Burn severity from two Sentinel-2 pictures of one tile, before and after a fire: the normalised burn ratio (NBR)
// of each, from narrow near-infrared (B8A) and shortwave infrared (B12), and its drop between them (dNBR), sorted
// into Key and Benson's (2006) classes in the colours the USGS and UN-SPIDER use. Pure, and shared by the worker
// (drawing, burned area), the key and the value under the cursor, so they classify alike. Both the drawing and the
// area read the bands bilinearly and the masks nearest; they differ only in the overview read (the tile's level for
// the drawing, 40 m for the area), which the card says.

import { NO_EVIDENCE } from "./choose";
import type { GeoRect } from "./grid";
import type { Rgb } from "./palette";

/** Below this summed reflectance (deep shadow, still water) the ratio is noise: none is given. */
const TOO_DARK = 0.01;

/** (B8A − B12) / (B8A + B12). Reflectance below zero counts as zero; null where the ground is too dark to say. */
export function nbr(nir08: number, swir22: number): number | null {
  const n = Math.max(0, nir08), s = Math.max(0, swir22);
  if (n + s < TOO_DARK) return null;
  return (n - s) / (n + s);
}

export interface SeverityClass {
  label: string;
  /** Lowest dNBR × 1000 in the class, inclusive (the first class is open below). */
  from: number;
  rgb: Rgb;
  /** Unburned ground is drawn see-through, so the burn stands out over the globe. */
  alpha: number;
}

export const SEVERITY: readonly SeverityClass[] = [
  { label: "Enhanced regrowth, high", from: -Infinity, rgb: [122, 135, 55], alpha: 255 },
  { label: "Enhanced regrowth, low", from: -250, rgb: [172, 190, 77], alpha: 255 },
  { label: "Unburned", from: -100, rgb: [10, 224, 66], alpha: 96 },
  { label: "Low", from: 100, rgb: [255, 247, 11], alpha: 255 },
  { label: "Moderate-low", from: 270, rgb: [255, 175, 56], alpha: 255 },
  { label: "Moderate-high", from: 440, rgb: [255, 100, 27], alpha: 255 },
  { label: "High", from: 660, rgb: [164, 31, 214], alpha: 255 },
];

/** The first class that counts as burned (Low); those below it are regrowth or unburned. */
export const FIRST_BURNED = 3;

/** The class of a drop in burn ratio. */
export function severityIndex(dnbr: number): number {
  const d = dnbr * 1000;
  let i = 0;
  for (let k = 1; k < SEVERITY.length; k++) if (d >= SEVERITY[k].from) i = k;
  return i;
}

/** Either picture's mask sees cloud, cloud shadow, cast shadow, cirrus or a defect: hatched, not guessed. */
export const NO_EVIDENCE_HERE = -1;
/** No data, water or snow in either picture, or ground too dark to read: left undrawn. */
export const NOT_MEASURED = -2;
/** Mask classes where a burn ratio says nothing about burning: no data (0), water (6), snow and ice (11). */
const NOT_GROUND: ReadonlySet<number> = new Set([0, 6, 11]);

/** What one place says in the two pictures: a class index, NO_EVIDENCE_HERE or NOT_MEASURED. */
export function verdict(classBefore: number, classAfter: number, nbrBefore: number | null, nbrAfter: number | null): number {
  if (NO_EVIDENCE.has(classBefore) || NO_EVIDENCE.has(classAfter)) return NO_EVIDENCE_HERE;
  if (NOT_GROUND.has(classBefore) || NOT_GROUND.has(classAfter) || nbrBefore === null || nbrAfter === null) return NOT_MEASURED;
  return severityIndex(nbrBefore - nbrAfter);
}

export interface SeverityCounts {
  /** Samples in each class, in SEVERITY's order. */
  byClass: number[];
  noEvidence: number;
  notMeasured: number;
  samples: number;
}

/** The verdict at n × n points spread evenly over the box (cell centres), counted. */
export function sampleRegion(r: GeoRect, n: number, at: (lat: number, lon: number) => number): SeverityCounts {
  const byClass = new Array<number>(SEVERITY.length).fill(0);
  let noEvidence = 0, notMeasured = 0;
  for (let j = 0; j < n; j++) {
    const lat = r.north - ((j + 0.5) / n) * (r.north - r.south);
    for (let i = 0; i < n; i++) {
      const v = at(lat, r.west + ((i + 0.5) / n) * (r.east - r.west));
      if (v === NO_EVIDENCE_HERE) noEvidence += 1;
      else if (v < 0) notMeasured += 1;
      else byClass[v] += 1;
    }
  }
  return { byClass, noEvidence, notMeasured, samples: n * n };
}

const EARTH_RADIUS_KM = 6371.0088;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** The box's area on a sphere of Earth's mean radius. Evenly spaced samples in latitude and longitude carry areas
 * that differ by the cosine of latitude, under 0.6 % across a 30 km box below 70°: each counts the same. */
export function regionAreaKm2(r: GeoRect): number {
  return EARTH_RADIUS_KM ** 2 * rad(r.east - r.west) * (Math.sin(rad(r.north)) - Math.sin(rad(r.south)));
}

/** Square kilometres of a share of the samples. */
export const shareKm2 = (count: number, c: SeverityCounts, regionKm2: number): number => (c.samples ? (count / c.samples) * regionKm2 : 0);

/** The area that burned at any severity (Low to High). */
export function burnedKm2(c: SeverityCounts, regionKm2: number): number {
  return shareKm2(c.byClass.slice(FIRST_BURNED).reduce((a, b) => a + b, 0), c, regionKm2);
}
