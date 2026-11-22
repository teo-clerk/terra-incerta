// The value of the shown layer at a point: fetch the layer's deepest tile for the day on show, read the pixel, and
// say what its colour means in the key. The reading is derived from the current layer, day and point on every
// render, never kept from an earlier one, so a new place, day or layer can never show the last one's value.
// A layer drawn in parts (one disc per satellite) is read from the parts drawn at the point (layers/value.ts, inBand).

import { useEffect, useMemo, useReducer } from "react";
import { decodeRgba, TILE_FETCH } from "../globe/pixels";
import type { Layer } from "../lib/types";
import { askedCount, mayAsk } from "./ask";
import type { PaletteEntry } from "./legend";
import { inBand, readingOf, tilePixel, valueTileUrl, type Reading, type TilePixel } from "./value";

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

/** A part of the layer and the day or frame it is showing. */
export type PartShown = { layer: Layer; day: string | null };

type Tile = { url: string; at: TilePixel };
type Target = { kind: "outside" } | { kind: "undrawn" } | { kind: "tiles"; tiles: Tile[] } | null;

const LOADING: ValueState = { kind: "loading", text: "Reading…" };

export function useValueAt(layer: Layer | null, day: string | null, palette: PaletteEntry[] | null, point: { lat: number; lon: number } | null,
  parts: readonly PartShown[] = []): ValueState | null {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const lat = point?.lat ?? null, lon = point?.lon ?? null;
  const partsKey = parts.map((p) => `${p.layer.id}@${p.day ?? ""}`).join(" ");
  const asked = askedCount();
  const target = useMemo<Target>(() => {
    if (!layer || !palette || lat === null || lon === null) return null;
    // A whole or part with no day or frame on show (none recent enough) draws nothing to read.
    // A layer from a new host is read only once the visitor has turned it on (layers/ask.ts).
    const sources = [{ layer, day }, ...parts].filter((s): s is { layer: Layer; day: string } => Boolean(s.day) && mayAsk(s.layer));
    if (!sources.length) return null;
    const drawn = sources.filter((s) => inBand(s.layer, lon));
    if (!drawn.length) return { kind: "undrawn" };
    const tiles: Tile[] = [];
    for (const s of drawn) {
      const at = tilePixel(lat, lon, s.layer.tiles.max_zoom);
      if (!at) return { kind: "outside" };
      tiles.push({ url: valueTileUrl(s.layer, s.day, at), at });
    }
    return { kind: "tiles", tiles };
    // The parts are keyed by what they show, not by the array, which is new on every render.
    // `asked` stands for the allowed hosts, which mayAsk reads: pressing a row from a new host recomputes this.
  }, [layer, day, palette, lat, lon, partsKey, asked]);
  const urlsKey = target?.kind === "tiles" ? target.tiles.map((t) => t.url).join(" ") : "";

  useEffect(() => {
    const urls = urlsKey ? urlsKey.split(" ").filter((u) => !decoded.has(u)) : [];
    if (!urls.length) return;
    let live = true;
    for (const url of urls) void load(url).then(() => { if (live) rerender(); });
    return () => { live = false; };
  }, [urlsKey]);

  if (!target || !layer || !palette) return null;
  if (target.kind === "outside") return { kind: "outside", text: "Beyond 85° the map's tiles stop: no reading." };
  if (target.kind === "undrawn") return { kind: "gap", text: "Nothing of this layer is drawn here for the clock's time." };
  const gaps = layer.legend?.gaps ?? DEFAULT_GAPS;
  const readings = target.tiles.map(({ url, at }): ValueState => {
    const rgba = decoded.get(url);
    if (rgba) {
      const i = (at.row * 256 + at.col) * 4;
      return readingOf([rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]], palette, gaps);
    }
    return failed.has(url) ? { kind: "error", text: "The tile for this day did not load: no reading." } : LOADING;
  });
  return readings.find((r) => r.kind === "value") ?? (readings.some((r) => r.kind === "loading") ? LOADING : readings[0]);
}
