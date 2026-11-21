// The scene as a Cesium imagery provider over its region, on Cesium's own geographic tiling. Each tile comes back
// as raw RGBA in the shape Cesium uploads straight to a texture (it flips the rows itself, the same on every
// browser, which an ImageBitmap would not guarantee). Busy, it declines and Cesium asks again next frame.

import { PixelFormat } from "@cesium/core";
import { Credit, Event, GeographicTilingScheme, Math as CesiumMath, Rectangle, type ImageryProvider, type TileProviderError } from "@cesium/engine";
import { finestM, type Mode } from "./bands";
import { BudgetExceeded } from "./broker";
import type { GeoRect } from "./grid";
import { levelRange, type SceneTiles } from "./tiles";

/** Cesium tiles being fetched or drawn at once: enough to keep six connections and the workers busy. */
const MAX_IN_FLIGHT = 10;

type RawTile = { internalFormat: number; width: number; height: number; bufferView: Uint8Array };

const empty = (): RawTile => ({ internalFormat: PixelFormat.RGBA, width: 1, height: 1, bufferView: new Uint8Array(4) });

/** Cesium asks again for a failed tile only when an error listener says so; twice is enough for a network blip. */
const TILE_RETRIES = 2;

/** Errors not worth asking again for: the page stopped the picture, or it has used its byte budget. */
const final = (e: unknown) => e instanceof BudgetExceeded || (e instanceof DOMException && e.name === "AbortError");

/** The scene's tiles over ``part`` of its region: the whole region, or one side of the antimeridian for a box over it
 * (Cesium's rectangles stay within ±180°; the levels are the whole region's). */
export function sceneProvider(tiles: SceneTiles, mode: Mode, credit: string, onError: (e: unknown) => void, part: GeoRect = tiles.region): ImageryProvider {
  const { region } = tiles;
  const tilingScheme = new GeographicTilingScheme();
  const { min, max } = levelRange(region, finestM(tiles.scene, mode), tiles.tilePx);
  let inFlight = 0;
  const errorEvent = new Event();
  // A listener also keeps Cesium from logging every failed tile to the console.
  errorEvent.addEventListener((err: TileProviderError) => {
    if (!final(err.error) && err.timesRetried < TILE_RETRIES) err.retry = true;
  });
  const provider = {
    tilingScheme,
    rectangle: Rectangle.fromDegrees(part.west, part.south, part.east, part.north),
    tileWidth: tiles.tilePx,
    tileHeight: tiles.tilePx,
    minimumLevel: min,
    maximumLevel: max,
    tileDiscardPolicy: undefined,
    errorEvent,
    credit: new Credit(credit, true),
    proxy: undefined,
    hasAlphaChannel: true,
    getTileCredits: () => [],
    pickFeatures: () => undefined,
    requestImage(x: number, y: number, level: number): Promise<RawTile> | undefined {
      if (inFlight >= MAX_IN_FLIGHT) return undefined;
      const r = tilingScheme.tileXYToRectangle(x, y, level);
      const deg = CesiumMath.toDegrees;
      inFlight += 1;
      return tiles.tile({ west: deg(r.west), south: deg(r.south), east: deg(r.east), north: deg(r.north) }, mode)
        .then((rgba): RawTile => (rgba
          ? { internalFormat: PixelFormat.RGBA, width: tiles.tilePx, height: tiles.tilePx, bufferView: new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength) }
          : empty()))
        // A failed tile that is not asked for again (out of budget, say) leaves Cesium drawing its coarser parent.
        .catch((e: unknown) => { onError(e); throw e; })
        .finally(() => { inFlight -= 1; });
    },
  };
  return provider as unknown as ImageryProvider;
}
