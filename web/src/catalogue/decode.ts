// The catalogue feed's records (src/eoatlas/feeds/catalogue.py): columns of OMM elements, checked before use and
// turned into objects with a ready SGP4 record. A file can hold Starlink's 11,000, so objects are decoded a slice at
// a time by the caller, letting the page answer between slices.

import { json2satrec, type SatRec } from "satellite.js";
import { cleanName } from "../globe/selection";
import { classOf, groupsOf, type SatelliteClass } from "./classes";

export type FeedName = "catalogue" | "starlink";

export interface CatalogueRecords {
  groups: string[];
  count: number;
  norad: number[];
  name: string[];
  cospar: string[];
  bits: number[];
  epoch: number[];
  n: number[];
  e: number[];
  i: number[];
  raan: number[];
  argp: number[];
  ma: number[];
  bstar: number[];
  ndot: number[];
  nddot: number[];
}

export interface CatalogueObject {
  norad: number;
  name: string;
  cospar: string;
  groups: string[];
  cls: SatelliteClass | "starlink" | null;
  epochMs: number;
  /** Revolutions a day. */
  meanMotion: number;
  eccentricity: number;
  inclinationDeg: number;
  /** Null when satellite.js could not set the elements up. */
  satrec: SatRec | null;
}

/** Far beyond any catalogue (the whole public one is about 30,000 objects in orbit). */
const MAX_COUNT = 50_000;
const MAX_NAME = 64;
const NUMBER_COLUMNS = ["epoch", "n", "e", "i", "raan", "argp", "ma", "bstar", "ndot", "nddot"] as const;

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function isCatalogueRecords(value: unknown): value is CatalogueRecords {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const r = value as Record<string, unknown>;
  const count = r.count;
  if (typeof count !== "number" || !Number.isInteger(count) || count < 0 || count > MAX_COUNT) return false;
  if (!Array.isArray(r.groups) || r.groups.length > 31 || !r.groups.every((g) => typeof g === "string")) return false;
  const column = (key: string): unknown[] | null => (Array.isArray(r[key]) && (r[key] as unknown[]).length === count ? r[key] as unknown[] : null);
  const norad = column("norad"), name = column("name"), cospar = column("cospar"), bits = column("bits");
  if (!norad?.every((v) => finite(v) && Number.isInteger(v) && v >= 1 && v <= 9_999_999)) return false;
  // Each object once: a number twice would draw two points that pick and select as one.
  if (new Set(norad).size !== count) return false;
  if (!name?.every((v) => typeof v === "string" && v.length <= MAX_NAME * 2)) return false;
  if (!cospar?.every((v) => typeof v === "string" && v.length <= 16)) return false;
  if (!bits?.every((v) => finite(v) && Number.isInteger(v) && v >= 0)) return false;
  if (!NUMBER_COLUMNS.every((key) => column(key)?.every(finite))) return false;
  const e = r.e as number[], n = r.n as number[];
  return e.every((v) => v >= 0 && v < 1) && n.every((v) => v > 0 && v < 20);
}

/** One object's elements as the OMM satellite.js reads (epoch to the millisecond: under 4 m along the track). */
function ommOf(r: CatalogueRecords, k: number): Parameters<typeof json2satrec>[0] {
  return {
    OBJECT_NAME: r.name[k], OBJECT_ID: r.cospar[k], NORAD_CAT_ID: r.norad[k],
    EPOCH: new Date(r.epoch[k]).toISOString().slice(0, 23),
    MEAN_MOTION: r.n[k], ECCENTRICITY: r.e[k], INCLINATION: r.i[k], RA_OF_ASC_NODE: r.raan[k],
    ARG_OF_PERICENTER: r.argp[k], MEAN_ANOMALY: r.ma[k], EPHEMERIS_TYPE: 0, CLASSIFICATION_TYPE: "U",
    ELEMENT_SET_NO: 999, REV_AT_EPOCH: 0, BSTAR: r.bstar[k], MEAN_MOTION_DOT: r.ndot[k], MEAN_MOTION_DDOT: r.nddot[k],
  };
}

function satrecOf(r: CatalogueRecords, k: number): SatRec | null {
  try {
    const rec = json2satrec(ommOf(r, k));
    return rec.error === 0 ? rec : null;
  } catch {
    return null;
  }
}

/** Objects ``from`` to ``to`` (all by default) of a checked file. */
export function decodeObjects(r: CatalogueRecords, feed: FeedName, from = 0, to = r.count): CatalogueObject[] {
  const out: CatalogueObject[] = [];
  for (let k = from; k < Math.min(to, r.count); k++) {
    const groups = groupsOf(r.bits[k], r.groups);
    out.push({
      norad: r.norad[k],
      name: cleanName(r.name[k]).slice(0, MAX_NAME) || `NORAD ${r.norad[k]}`,
      cospar: r.cospar[k],
      groups,
      cls: feed === "starlink" ? "starlink" : classOf(groups),
      epochMs: r.epoch[k],
      meanMotion: r.n[k],
      eccentricity: r.e[k],
      inclinationDeg: r.i[k],
      satrec: satrecOf(r, k),
    });
  }
  return out;
}
