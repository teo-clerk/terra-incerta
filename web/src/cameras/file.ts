// Finland's road cameras (fusion phase 8, stage 2), as the cameras' job writes them (src/eoatlas/feeds/cameras.py)
// from Digitraffic's station list: each camera's id, place, road, position and views, as columns. Read here as
// strictly as the publish check writes it: a view's id is the only part of a picture's address, so nothing else from
// the file ever reaches one.

import { loadFeedFile, type FeedFile } from "../feeds/load";

export interface CameraRecords {
  id: string[];
  name: string[];
  road: (number | null)[];
  lat: number[];
  lon: number[];
  views: string[][];
}
export interface Camera {
  id: string;
  name: string;
  road: number | null;
  lat: number;
  lon: number;
  views: string[];
}
export interface LoadedCameras {
  file: Omit<FeedFile<unknown>, "records">;
  cameras: Camera[];
}

/** The publish check refuses more. */
export const MAX_CAMERAS_BYTES = 1024 * 1024;
const MAX_CAMERAS = 5000;
const MAX_VIEWS = 9;
const MAX_NAME = 60;
/** Within this, a place's card names its nearest camera. */
export const NEAR_KM = 15;
const PICTURE_HOST = "https://weathercam.digitraffic.fi";
const CAMERA_ID = /^C\d{5}$/;
const VIEW_ID = /^C\d{7}$/;
// The characters the job's text cleaner drops (src/eoatlas/feeds/outside.py _CONTROL): control characters and the
// invisible or direction-changing ones that could make a name read as another.
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const column = (v: unknown, n: number, ok: (x: unknown, i: number) => boolean): boolean => Array.isArray(v) && v.length === n && v.every(ok);

export function isCameraRecords(v: unknown): v is CameraRecords {
  if (!isObject(v) || !Array.isArray(v.id)) return false;
  const n = v.id.length;
  if (n < 1 || n > MAX_CAMERAS || !v.id.every((x) => typeof x === "string" && CAMERA_ID.test(x)) || new Set(v.id).size !== n) return false;
  const ids = v.id as string[];
  // A name's length in characters (code points), as the job counts it, not in UTF-16 units.
  return column(v.name, n, (x) => typeof x === "string" && x.length >= 1 && [...x].length <= MAX_NAME && !CONTROL.test(x) && x === x.trim())
    && column(v.road, n, (x) => x === null || (typeof x === "number" && Number.isInteger(x) && x >= 1 && x <= 99_999))
    && column(v.lat, n, (x) => num(x) && x >= 59.4 && x <= 70.3)
    && column(v.lon, n, (x) => num(x) && x >= 19.0 && x <= 31.8)
    && column(v.views, n, (x, i) => Array.isArray(x) && x.length >= 1 && x.length <= MAX_VIEWS && new Set(x).size === x.length
      && x.every((w) => typeof w === "string" && VIEW_ID.test(w) && w.startsWith(ids[i])));
}

export const camerasOf = (r: CameraRecords): Camera[] =>
  r.id.map((id, i) => ({ id, name: r.name[i], road: r.road[i], lat: r.lat[i], lon: r.lon[i], views: r.views[i] }));

export async function loadCameras(signal: AbortSignal): Promise<LoadedCameras> {
  const { records, ...file } = await loadFeedFile("cameras", isCameraRecords, signal, { maxBytes: MAX_CAMERAS_BYTES });
  return { file, cameras: camerasOf(records) };
}

/** A view's newest picture on Digitraffic, or null for anything that is not a view's id. */
export const pictureUrl = (viewId: string): string | null => (VIEW_ID.test(viewId) ? `${PICTURE_HOST}/${viewId}.jpg` : null);

const RAD = Math.PI / 180;
const EARTH_KM = 6371.0088;
function km(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const a = Math.sin(((lat2 - lat1) * RAD) / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(((lon2 - lon1) * RAD) / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** The camera nearest a place within NEAR_KM, with how far it is; none farther. By the clicked place only. */
export function nearestCamera(cameras: readonly Camera[], lat: number, lon: number): { camera: Camera; km: number } | null {
  let best: { camera: Camera; km: number } | null = null;
  for (const camera of cameras) {
    const d = km(lat, lon, camera.lat, camera.lon);
    if (d <= NEAR_KM && (!best || d < best.km)) best = { camera, km: d };
  }
  return best;
}
