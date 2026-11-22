// The value under the cursor: which tile and pixel of a layer hold a point, and what that pixel's colour means in
// the layer's key. A colour is matched only if it is exactly in the key: colormap tiles are read byte for byte, and
// neighbouring bins of a ramp can differ by a single level, so any tolerance would pick a neighbour's label. A
// transparent pixel or a colour off the key is an abstention, never the nearest guess.

import { mercatorPixel, MAX_MERCATOR_LAT, TILE_PX } from "../globe/terrainMath";
import type { PaletteEntry } from "./legend";

/** Below this alpha a pixel is treated as transparent (no data). */
const OPAQUE_ALPHA = 128;
/** Half the Web Mercator world in metres (EPSG:3857). */
const HALF_WORLD_M = 20037508.342789244;

export type TilePixel = { z: number; x: number; y: number; col: number; row: number };
export type Reading = { kind: "value" | "gap" | "unmatched"; text: string };
type Templated = { tiles: { url: string | null; type: string } };

/** Whether a layer is drawn at ``lon``: everywhere, or within its band (west edge in, east edge out, but 180° in). */
export function inBand(layer: { tiles: { lon_band?: readonly [number, number] | null } }, lon: number): boolean {
  const band = layer.tiles.lon_band;
  if (!band) return true;
  return lon >= band[0] && (lon < band[1] || (band[1] === 180 && lon === 180));
}

export function tilePixel(lat: number, lon: number, z: number): TilePixel | null {
  if (Math.abs(lat) > MAX_MERCATOR_LAT) return null;
  const n = 2 ** z;
  const world = TILE_PX * n;
  const { px, py } = mercatorPixel(lat, lon, z);
  const wx = ((Math.floor(px) % world) + world) % world;
  const wy = Math.min(world - 1, Math.max(0, Math.floor(py)));
  return { z, x: Math.floor(wx / TILE_PX), y: Math.floor(wy / TILE_PX), col: wx % TILE_PX, row: wy % TILE_PX };
}

export function tileBox(x: number, y: number, z: number): { west: number; south: number; east: number; north: number } {
  const size = (2 * HALF_WORLD_M) / 2 ** z;
  return { west: -HALF_WORLD_M + x * size, east: -HALF_WORLD_M + (x + 1) * size, north: HALF_WORLD_M - y * size, south: HALF_WORLD_M - (y + 1) * size };
}

export function valueTileUrl(layer: Templated, day: string, key: { z: number; x: number; y: number }): string {
  const box = tileBox(key.x, key.y, key.z);
  return (layer.tiles.url ?? "")
    .replaceAll("{date}", day).replaceAll("{time}", day)
    .replaceAll("{z}", String(key.z)).replaceAll("{x}", String(key.x)).replaceAll("{y}", String(key.y))
    .replaceAll("{westProjected}", String(box.west)).replaceAll("{southProjected}", String(box.south))
    .replaceAll("{eastProjected}", String(box.east)).replaceAll("{northProjected}", String(box.north));
}

function exact(rgb: readonly number[], palette: readonly PaletteEntry[]): PaletteEntry | null {
  return palette.find((e) => e.rgb[0] === rgb[0] && e.rgb[1] === rgb[1] && e.rgb[2] === rgb[2]) ?? null;
}

export function readingOf(rgba: readonly [number, number, number, number], palette: readonly PaletteEntry[], gaps: string): Reading {
  if (rgba[3] < OPAQUE_ALPHA) return { kind: "gap", text: gaps };
  const entry = exact(rgba, palette);
  if (!entry) return { kind: "unmatched", text: "This colour is not in the key (a blended edge): no reading." };
  // A unitless index ("42") means nothing alone, and rain and snow share units: say which quantity it is.
  const severalMaps = new Set(palette.map((p) => p.map)).size > 1;
  if (!entry.units) return { kind: "value", text: entry.map ? `${entry.map}: ${entry.label}` : entry.label };
  const value = `${entry.label} ${entry.units}`;
  return { kind: "value", text: severalMaps ? `${entry.map} ${value}` : value };
}
