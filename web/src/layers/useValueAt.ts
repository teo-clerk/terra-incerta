// The value of the shown layer at a point: fetch the layer's deepest tile for the day on show, read the pixel, and
// say what its colour means in the key. The reading is derived from the current layer, day and point on every
// render, never kept from an earlier one, so a new place, day or layer can never show the last one's value.

import { useEffect, useMemo, useReducer } from "react";
import { decodeRgba, TILE_FETCH } from "../globe/pixels";
import type { Layer } from "../lib/types";
import type { PaletteEntry } from "./legend";
import { readingOf, tilePixel, valueTileUrl, type Reading, type TilePixel } from "./value";

/** Decoded tiles kept (256 × 256 × 4 bytes = 256 kB each). */
const CACHE_TILES = 16;
const DEFAULT_GAPS = "No reading here for this day.";

export type ValueState = Reading | { kind: "loading" | "error" | "outside"; text: string };

const pending = new Map<string, Promise<void>>();
const decoded = new Map<string, Uint8ClampedArray>();
const failed = new Set<string>();

function remember(url: string, rgba: Uint8ClampedArray): void {
  decoded.delete(url);
  decoded.set(url, rgba);
  while (decoded.size > CACHE_TILES) decoded.delete(decoded.keys().next().value as string);
}

/** Starts (or joins) the fetch of one tile; resolves once it is decoded or has failed. */
function load(url: string): Promise<void> {
  const inFlight = pending.get(url);
  if (inFlight) return inFlight;
  failed.delete(url);
  const made = fetch(url, TILE_FETCH)
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.blob(); })
    .then((b) => decodeRgba(b))
    .then((rgba) => remember(url, rgba), () => { failed.add(url); })
    .finally(() => pending.delete(url));
  pending.set(url, made);
  return made;
}

type Target = { kind: "outside" } | { kind: "tile"; url: string; at: TilePixel } | null;

export function useValueAt(layer: Layer | null, day: string | null, palette: PaletteEntry[] | null, point: { lat: number; lon: number } | null): ValueState | null {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const lat = point?.lat ?? null, lon = point?.lon ?? null;
  const target = useMemo<Target>(() => {
    if (!layer || !day || !palette || lat === null || lon === null) return null;
    const at = tilePixel(lat, lon, layer.tiles.max_zoom);
    return at ? { kind: "tile", url: valueTileUrl(layer, day, at), at } : { kind: "outside" };
  }, [layer, day, palette, lat, lon]);
  const url = target?.kind === "tile" ? target.url : null;

  useEffect(() => {
    if (!url || decoded.has(url)) return;
    let live = true;
    void load(url).then(() => { if (live) rerender(); });
    return () => { live = false; };
  }, [url]);

  if (!target || !layer || !palette) return null;
  if (target.kind === "outside") return { kind: "outside", text: "Beyond 85° the map's tiles stop: no reading." };
  const rgba = decoded.get(target.url);
  if (rgba) {
    const i = (target.at.row * 256 + target.at.col) * 4;
    return readingOf([rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]], palette, layer.legend?.gaps ?? DEFAULT_GAPS);
  }
  if (failed.has(target.url)) return { kind: "error", text: "The tile for this day did not load: no reading." };
  return { kind: "loading", text: "Reading…" };
}
