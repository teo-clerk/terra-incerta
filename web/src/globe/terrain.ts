// 3D relief from Terrain Tiles (Terrarium PNGs on AWS Open Data, no key), drawn by Cesium as heightmaps on a
// geographic tiling scheme (Web Mercator would leave a hole beyond ±85°, in plain view from orbit). The sea is
// flat at 0 m; the point card reads the raw value, sea floor included.

import { Credit, CustomHeightmapTerrainProvider, GeographicTilingScheme, Math as CesiumMath } from "@cesium/engine";
import { decodeRgba, TILE_FETCH } from "./pixels";
import { TERRAIN_NOTICES } from "./terrainCredits";
import {
  bilinear,
  clampToTiles,
  mercatorPixel,
  pointHeight,
  SHALLOW_M,
  sampleHeights,
  terrariumHeight,
  TILE_PX,
  tilesFor,
  zoomFor,
  type Rect,
  type TileKey,
} from "./terrainMath";

export const TERRARIUM_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
/** Heights per side of one Cesium terrain tile. */
const GRID = 65;
/** Beyond this level Cesium refines the last heightmap itself instead of asking for more (z13 ≈ 19 m/px). */
const MAX_LEVEL = 12;
/** The zoom read for one clicked point's height: about 38 m per pixel at the equator. The point card says how wide
 * that tile is, since fetching it tells the host roughly where the point is. */
export const POINT_ZOOM = 12;
/** The zoom read first, and kept at sea: finer ocean tiles are striped with artefacts (SOURCES.md). */
const SEA_ZOOM = 10;

/** Terrain requests in flight at once; Cesium asks again next frame when the provider declines. */
const MAX_IN_FLIGHT = 8;
/** Decoded tiles kept (256 × 256 floats = 256 kB each). */
const CACHE_TILES = 48;

/** The attribution Terrain Tiles require (github.com/tilezen/joerd, docs/attribution.md, read 2026-11-13). */
const ATTRIBUTION = [
  'Relief: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener noreferrer">Terrain Tiles</a> on AWS Open Data.',
  ...TERRAIN_NOTICES,
].join(" ");

const tileUrl = (k: TileKey) => TERRARIUM_URL.replace("{z}", String(k.z)).replace("{x}", String(k.x)).replace("{y}", String(k.y));

/** Terrarium heights from a tile's exact RGB bytes. */
async function decode(blob: Blob): Promise<Float32Array> {
  const rgba = await decodeRgba(blob, TILE_PX);
  const heights = new Float32Array(TILE_PX * TILE_PX);
  for (let i = 0; i < heights.length; i++) heights[i] = terrariumHeight(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
  return heights;
}

/** Decoded tiles, most recently used last; a failed fetch is forgotten so it can be tried again later. */
class TileCache {
  private readonly tiles = new Map<string, Promise<Float32Array>>();

  get(k: TileKey): Promise<Float32Array> {
    const id = `${k.z}/${k.x}/${k.y}`;
    const hit = this.tiles.get(id);
    if (hit) {
      this.tiles.delete(id);
      this.tiles.set(id, hit);
      return hit;
    }
    const made = fetch(tileUrl(k), TILE_FETCH)
      .then((r) => { if (!r.ok) throw new Error(`elevation tile ${id}: HTTP ${r.status}`); return r.blob(); })
      .then(decode);
    made.catch(() => this.tiles.delete(id));
    this.tiles.set(id, made);
    while (this.tiles.size > CACHE_TILES) this.tiles.delete(this.tiles.keys().next().value as string);
    return made;
  }
}

function reader(keys: readonly TileKey[], tiles: readonly Float32Array[]) {
  const byTile = new Map(keys.map((k, i) => [`${k.x}/${k.y}`, tiles[i]]));
  const clamp = clampToTiles(keys);
  return (x: number, y: number): number => {
    const [cx, cy] = clamp(x, y);
    const tx = Math.floor(cx / TILE_PX), ty = Math.floor(cy / TILE_PX);
    const tile = byTile.get(`${tx}/${ty}`);
    return tile ? tile[(cy - ty * TILE_PX) * TILE_PX + (cx - tx * TILE_PX)] : 0;
  };
}

export interface Terrain {
  provider: CustomHeightmapTerrainProvider;
  /** Height in metres at a point (negative on the sea floor), read from the elevation tiles. */
  elevationAt: (lat: number, lon: number) => Promise<number>;
  /** Terrain tiles asked for and failed so far; a failed tile is drawn flat. */
  stats: () => { requested: number; failed: number };
}

/** On a phone, tiles this coarse (11° across and more, a height every 19 km) are drawn flat and never fetched: they are
 * seen from thousands of kilometres up, where the highest mountain is a fifth of a pixel. Fetching them took 1.5 MB
 * of the landing view and held back its pictures. */
export const FLAT_TO_LEVEL = 4;

export function createTerrain({ flatFromAfar = false } = {}): Terrain {
  const cache = new TileCache();
  const tilingScheme = new GeographicTilingScheme();
  let inFlight = 0, requested = 0, failed = 0;

  const heightmap = (x: number, y: number, level: number): Promise<Float32Array> | undefined => {
    if (flatFromAfar && level <= FLAT_TO_LEVEL) return Promise.resolve(new Float32Array(GRID * GRID));
    if (inFlight >= MAX_IN_FLIGHT) return undefined;
    const r = tilingScheme.tileXYToRectangle(x, y, level);
    const rect: Rect = { west: CesiumMath.toDegrees(r.west), south: CesiumMath.toDegrees(r.south), east: CesiumMath.toDegrees(r.east), north: CesiumMath.toDegrees(r.north) };
    const z = zoomFor(level, (rect.north + rect.south) / 2);
    const keys = tilesFor(rect, GRID, z);
    inFlight += 1;
    requested += 1;
    return Promise.all(keys.map((k) => cache.get(k)))
      .then((tiles) => sampleHeights(rect, GRID, z, reader(keys, tiles)))
      .catch(() => { failed += 1; return new Float32Array(GRID * GRID); })
      .finally(() => { inFlight -= 1; });
  };

  const provider = new CustomHeightmapTerrainProvider({
    callback: heightmap,
    width: GRID,
    height: GRID,
    tilingScheme,
    credit: new Credit(ATTRIBUTION, false),
  });
  // Cesium's default answer is "unknown", which would have it ask for ever finer tiles for ever.
  provider.getTileDataAvailable = (_x: number, _y: number, level: number) => level <= MAX_LEVEL;

  const sampleAt = async (lat: number, lon: number, z: number): Promise<number> => {
    const { px, py } = mercatorPixel(lat, lon, z);
    const n = 2 ** z;
    const key = { z, x: Math.min(n - 1, Math.floor(px / TILE_PX)), y: Math.min(n - 1, Math.floor(py / TILE_PX)) };
    const tile = await cache.get(key);
    return bilinear(px, py, reader([key], [tile]), TILE_PX * n);
  };
  // Coarse first: it says whether the point is at sea, where the fine tiles are not to be trusted.
  const elevationAt = async (lat: number, lon: number): Promise<number> => {
    const coarse = await sampleAt(lat, lon, SEA_ZOOM);
    return coarse <= SHALLOW_M ? coarse : pointHeight(coarse, await sampleAt(lat, lon, POINT_ZOOM));
  };

  return { provider, elevationAt, stats: () => ({ requested, failed }) };
}
