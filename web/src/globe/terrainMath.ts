// The arithmetic behind the 3D relief: Terrarium elevation tiles (Web Mercator PNGs from AWS Open Data) resampled
// onto Cesium's geographic terrain tiles. Pure, so it is tested without a network or a GPU.

/** Web Mercator stops here: beyond it the projection runs to infinity, so latitudes are clamped. */
export const MAX_MERCATOR_LAT = 85.05112878;
export const TILE_PX = 256;
export const MAX_TERRARIUM_ZOOM = 13;

export type Rect = { west: number; south: number; east: number; north: number };
export type TileKey = { z: number; x: number; y: number };
/** Reads the height (m) at an integer global pixel (x, y) of the zoom level being sampled. */
export type PixelHeight = (x: number, y: number) => number;

/** Terrarium encodes metres as (R·256 + G + B/256) − 32768. */
export function terrariumHeight(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

/** Global pixel coordinates of a point at zoom ``z`` (the world is 256·2^z pixels wide). */
export function mercatorPixel(lat: number, lon: number, z: number): { px: number; py: number } {
  const world = TILE_PX * 2 ** z;
  const phi = (Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat)) * Math.PI) / 180;
  const px = ((lon + 180) / 360) * world;
  const py = ((1 - Math.log(Math.tan(phi) + 1 / Math.cos(phi)) / Math.PI) / 2) * world;
  return { px, py };
}

/** The Terrarium zoom for a geographic tile at ``level`` centred on ``lat``: one finer than the tile at the
 * equator, coarser where Mercator stretches latitude, so each tile needs about two images, not a dozen. */
export function zoomFor(level: number, lat: number): number {
  const stretch = 1 / Math.cos((Math.min(Math.abs(lat), MAX_MERCATOR_LAT) * Math.PI) / 180);
  return Math.max(0, Math.min(MAX_TERRARIUM_ZOOM, level + 1 - Math.floor(Math.log2(stretch))));
}

/** The Mercator tiles under ``rect`` at zoom ``z``. A grid edge that lands exactly on a tile boundary belongs to
 * the tile before it; reads beyond the loaded tiles are clamped (``clampToTiles``), at most one pixel. */
export function tilesFor(rect: Rect, size: number, z: number): TileKey[] {
  if (size < 2) return [];
  const n = 2 ** z;
  const a = mercatorPixel(rect.north, rect.west, z);
  const b = mercatorPixel(rect.south, rect.east, z);
  const index = (px: number) => Math.max(0, Math.min(n - 1, Math.floor(px / TILE_PX)));
  const x0 = index(a.px), x1 = index(b.px - 1e-6), y0 = index(a.py), y1 = index(b.py - 1e-6);
  const keys: TileKey[] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) keys.push({ z, x, y });
  return keys;
}

/** Clamps a global pixel into the block of tiles that was loaded, so a read never needs one that was not. */
export function clampToTiles(keys: readonly TileKey[]): (x: number, y: number) => [number, number] {
  const xs = keys.map((k) => k.x), ys = keys.map((k) => k.y);
  const minX = Math.min(...xs) * TILE_PX, maxX = (Math.max(...xs) + 1) * TILE_PX - 1;
  const minY = Math.min(...ys) * TILE_PX, maxY = (Math.max(...ys) + 1) * TILE_PX - 1;
  return (x, y) => [Math.max(minX, Math.min(maxX, x)), Math.max(minY, Math.min(maxY, y))];
}

/** Bilinear interpolation with each pixel's value at its top-left corner, clamped to the world's edges. */
export function bilinear(px: number, py: number, read: PixelHeight, worldPx: number): number {
  const fx = Math.max(0, Math.min(worldPx - 1, px)), fy = Math.max(0, Math.min(worldPx - 1, py));
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const x1 = Math.min(worldPx - 1, x0 + 1), y1 = Math.min(worldPx - 1, y0 + 1);
  const tx = fx - x0, ty = fy - y0;
  const top = read(x0, y0) * (1 - tx) + (tx > 0 ? read(x1, y0) * tx : 0);
  const bottom = ty > 0 ? read(x0, y1) * (1 - tx) + (tx > 0 ? read(x1, y1) * tx : 0) : 0;
  return top * (1 - ty) + bottom * ty;
}

/** A size × size heightmap for ``rect``, north row first as Cesium expects, sampled at zoom ``z``. Heights below
 * sea level become 0: the sea floor would otherwise poke up through the imagery of the sea surface. */
export function sampleHeights(rect: Rect, size: number, z: number, read: PixelHeight): Float32Array {
  const out = new Float32Array(size * size);
  const worldPx = TILE_PX * 2 ** z;
  for (let j = 0; j < size; j++) {
    const lat = rect.north - ((rect.north - rect.south) * j) / (size - 1);
    for (let i = 0; i < size; i++) {
      const lon = rect.west + ((rect.east - rect.west) * i) / (size - 1);
      const { px, py } = mercatorPixel(lat, lon, z);
      out[j * size + i] = Math.max(0, bilinear(px, py, read, worldPx));
    }
  }
  return out;
}

/** Deeper than this the coarse reading is open sea (or a deep depression), where fine Terrarium tiles cannot be
 * trusted; the fine tile is then not even fetched. */
export const SHALLOW_M = -50;
/** On a coast the fine reading is kept if it is within this of the coarse one; artefacts differ by kilometres. */
const COAST_AGREE_M = 200;

/** The height to report for a point from a coarse (zoom 10) and a fine (zoom 12) reading. In the open ocean the
 * fine tiles are striped with artefacts (columns of 0 and of −13 km), while zoom 10 is clean, so at sea the coarse
 * sea floor is kept; on land, and on a coast where the two agree, the fine reading. */
export function pointHeight(coarse: number, fine: number): number {
  // Land in the coarse view but deep sea in the fine one: an artefact stripe at a shoreline, not a trench.
  if (coarse >= 0) return fine < SHALLOW_M ? coarse : fine;
  if (coarse > SHALLOW_M && Math.abs(fine - coarse) < COAST_AGREE_M) return fine;
  return coarse;
}
