// Earth Search's STAC catalogue of Sentinel-2 L2A (collection sentinel-2-c1-l2a, Element 84 on AWS, no key): the
// search body, and the answer checked field by field before anything reaches the page. Only files under the
// collection's own bucket path are ever read, and each scene's grid, scaling and size must check out.

import { affineFrom, type Affine, type GeoRect } from "./grid";
import { utmFromEpsg, type UtmZone } from "./utm";

export const STAC_SEARCH = "https://earth-search.aws.element84.com/v1/search";
export const COLLECTION = "sentinel-2-c1-l2a";
export const ASSET_PREFIX = "https://e84-earth-search-sentinel-data.s3.us-west-2.amazonaws.com/sentinel-2-c1-l2a/";

export type AssetRole = "visual" | "red" | "nir" | "nir08" | "swir22" | "scl";
const ROLES: readonly AssetRole[] = ["visual", "red", "nir", "nir08", "swir22", "scl"];
const REFLECTANCE: ReadonlySet<AssetRole> = new Set(["red", "nir", "nir08", "swir22"]);

export interface SceneAsset {
  href: string;
  affine: Affine;
  width: number;
  height: number;
  /** Surface reflectance = value × scale + offset (1 and 0 for the 8-bit picture and the scene classes). */
  scale: number;
  offset: number;
  fileSize: number | null;
}

export interface Scene {
  id: string;
  satellite: string;
  taken: Date;
  epsg: number;
  zone: UtmZone;
  gridCode: string;
  datatake: string | null;
  sceneCloudPct: number;
  assets: Partial<Record<AssetRole, SceneAsset>>;
}

/** The box a place sends, in kilometres across, and the wider view's. */
export const BOX_KM = 20;
export const WIDE_KM = 60;

/** The box a search covers. Over the antimeridian its longitudes run on past 180° (east > 180): UTM and every sample
 * read 180.05° as −179.95°, so the box stays one box, split only where the catalogue's bbox and Cesium's rectangles
 * need it (regionParts). */
export type Region = GeoRect;

const ITEM_ID = /^S2[A-D]_T\d{2}[A-Z]{3}_\d{8}T\d{6}_L2A$/;
const FILE = /^[0-9A-Za-z/_.-]+\.tif$/;
const SATELLITE: Record<string, string> = { S2A: "Sentinel-2A", S2B: "Sentinel-2B", S2C: "Sentinel-2C", S2D: "Sentinel-2D" };
const SNAP = 0.05;
/** Twice the page asked for: a longer answer is cut, not read to the end. */
const MAX_FEATURES = 48;
/** No Sentinel-2 file is near 2 GB (the largest, true colour, is about 260 MB). */
const MAX_FILE_BYTES = 2e9;
const KM_PER_DEG = 111.32;

/** A square about ``sizeKm`` across around a point, snapped outward to 0.05° (the point itself is never sent). */
export function regionAround(lat: number, lon: number, sizeKm = BOX_KM): Region {
  const halfLat = sizeKm / 2 / KM_PER_DEG;
  const halfLon = halfLat / Math.max(0.1, Math.cos((lat * Math.PI) / 180));
  const at = ((((lon + 180) % 360) + 360) % 360) - 180;
  const down = (v: number) => Math.floor(v / SNAP + 1e-9) * SNAP, up = (v: number) => Math.ceil(v / SNAP - 1e-9) * SNAP;
  // To two decimals exactly, so the box sent reads 12.35, not 12.350000000000001.
  const round = (v: number) => Number((Math.round(v / SNAP) * SNAP).toFixed(2));
  let west = down(at - halfLon), east = up(at + halfLon);
  // West of −180° the box is moved a turn east, so its west edge is always in [−180°, 180°) and its east may pass 180°.
  if (west < -180) { west += 360; east += 360; }
  return {
    west: round(west), east: round(east),
    south: round(Math.max(-85, down(lat - halfLat))), north: round(Math.min(85, up(lat + halfLat))),
  };
}

/** The box as rectangles within ±180°: itself, or its two sides of the antimeridian. */
export function regionParts(r: GeoRect): GeoRect[] {
  if (r.east <= 180) return [r];
  const { south, north } = r;
  return [{ west: r.west, south, east: 180, north }, { west: -180, south, east: Number((r.east - 360).toFixed(2)), north }];
}

const iso = (d: Date) => `${d.toISOString().slice(0, 19)}Z`;

const GRID_CODE = /^MGRS-\d{1,2}[A-Z]{3}$/;
/** A pass (datatake) as ESA names it, e.g. GS2C_20261031T100141_011246_N05.13; scenes are joined only on such a name. */
const DATATAKE = /^GS2[A-Z]_\d{8}T\d{6}_\d{6}_N\d{2}\.\d{2}$/;

/** The search for scenes over a box in a time window, newest first; with a tile's grid code (as the catalogue
 * gave it), that tile's scenes only, so a box over two or three tiles does not fill the page with the others. */
export function searchBody(r: GeoRect, from: Date, to: Date, limit = 12, gridCode?: string): object {
  return {
    collections: [COLLECTION],
    bbox: [r.west, r.south, r.east, r.north],
    datetime: `${iso(from)}/${iso(to)}`,
    sortby: [{ field: "properties.datetime", direction: "desc" }],
    limit,
    ...(gridCode && GRID_CODE.test(gridCode) ? { query: { "grid:code": { eq: gridCode } } } : {}),
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Pixels of 10, 20 or 60 m on a UTM grid: an easting within 2,000 km and a northing within 20,000 km (the southern
 * hemisphere's false northing is 10,000 km). Anything else is no Sentinel-2 file, and a denormal pixel size would
 * turn every window into the whole file. */
const plausibleGrid = (a: { x0: number; y0: number; res: number }) =>
  a.res >= 5 && a.res <= 200 && Math.abs(a.x0) <= 2e6 && Math.abs(a.y0) <= 2e7;

function asset(role: AssetRole, raw: unknown): SceneAsset | null {
  if (!isObject(raw) || typeof raw.href !== "string") return null;
  const href = raw.href;
  if (!href.startsWith(ASSET_PREFIX) || href.includes("..") || !FILE.test(href.slice(ASSET_PREFIX.length))) return null;
  const transform = raw["proj:transform"], shape = raw["proj:shape"];
  const affine = Array.isArray(transform) ? affineFrom(transform as number[]) : null;
  if (!affine || !plausibleGrid(affine) || !Array.isArray(shape) || shape.length !== 2 || !shape.every((v) => Number.isInteger(v) && v > 0 && v <= 20_000)) return null;
  const bands = Array.isArray(raw["raster:bands"]) ? raw["raster:bands"] : [];
  const first = isObject(bands[0]) ? bands[0] : {};
  let scale = 1, offset = 0;
  if (REFLECTANCE.has(role)) {
    scale = finite(first.scale) ? first.scale : 1;
    offset = finite(first.offset) ? first.offset : 0;
    // Earth Search's L2A: DN × 0.0001, less 0.1 from processing baseline 04.00 (a 1000 DN offset), none before.
    if (scale !== 0.0001 || (offset !== -0.1 && offset !== 0)) return null;
  }
  const size = raw["file:size"];
  return { href, affine, width: shape[1] as number, height: shape[0] as number, scale, offset,
    fileSize: finite(size) && size > 0 && size < MAX_FILE_BYTES ? size : null };
}

function scene(raw: unknown): Scene | null {
  if (!isObject(raw) || typeof raw.id !== "string" || !ITEM_ID.test(raw.id) || !isObject(raw.properties) || !isObject(raw.assets)) return null;
  const p = raw.properties;
  const taken = typeof p.datetime === "string" ? new Date(p.datetime) : new Date(Number.NaN);
  const epsg = p["proj:epsg"];
  const zone = finite(epsg) ? utmFromEpsg(epsg) : null;
  const cloud = p["eo:cloud_cover"];
  if (Number.isNaN(taken.getTime()) || !zone || !finite(cloud) || cloud < 0 || cloud > 100 || typeof p["grid:code"] !== "string") return null;
  const assets: Partial<Record<AssetRole, SceneAsset>> = {};
  for (const role of ROLES) {
    if (!(role in raw.assets)) continue;
    const a = asset(role, raw.assets[role]);
    if (!a) return null;
    assets[role] = a;
  }
  if (!assets.visual || !assets.scl) return null;
  return {
    id: raw.id, satellite: SATELLITE[raw.id.slice(0, 3)] ?? raw.id.slice(0, 3), taken, epsg: epsg as number, zone,
    gridCode: p["grid:code"] as string, datatake: typeof p["s2:datatake_id"] === "string" && DATATAKE.test(p["s2:datatake_id"]) ? p["s2:datatake_id"] : null,
    sceneCloudPct: p["eo:cloud_cover"] as number, assets,
  };
}

/** The usable scenes in a search answer, and how many were left out for failing a check. Throws when the answer
 * is not a feature collection at all. */
export function parseScenes(body: unknown): { scenes: Scene[]; skipped: number } {
  if (!isObject(body) || !Array.isArray(body.features)) throw new Error("unexpected answer from the Sentinel-2 catalogue");
  const parsed = body.features.slice(0, MAX_FEATURES).map(scene);
  return { scenes: parsed.filter((s): s is Scene => s !== null), skipped: parsed.filter((s) => s === null).length };
}
