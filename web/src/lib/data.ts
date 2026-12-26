// Loading the JSON the Python side publishes, with shape checks at the boundary: a malformed file is an
// error the page shows, never a half-drawn globe.

import { useEffect, useState } from "react";
import type { ElementsFile, LayerRegistry, LegendsFile } from "./types";

export type Loaded<T> = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: T };

type Guard<T> = (value: unknown) => value is T;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

const isString = (v: unknown): v is string => typeof v === "string";
const LIGHTING = new Set(["any", "day", "night"]);
const CATEGORIES = new Set(["base", "overlay", "map", "night"]);

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const TILED = new Set(["xyz", "wmts-kvp", "wms"]);
const HEX = /^#[0-9a-f]{6}$/;

const isLegendSpec = (g: unknown): boolean =>
  g === null || (isObject(g) && (g.type === "colormap" || g.type === "classes") && (g.colormap === null || isString(g.colormap)) &&
    Array.isArray(g.classes) && g.classes.every((c) => isObject(c) && isString(c.colour) && HEX.test(c.colour) && isString(c.label)) &&
    (g.gaps === null || isString(g.gaps)) && typeof g.typical === "boolean");

const isBand = (b: unknown): boolean =>
  Array.isArray(b) && b.length === 2 && b.every(isNumber) && -180 <= b[0] && b[0] < b[1] && b[1] <= 180;

/** Tiles the globe can draw: a type, a URL (or none, for a legend-only layer), zoom range and tile size for a tiled
 * source, and a lag for a daily layer. */
const isTiles = (t: unknown): boolean =>
  isObject(t) && isString(t.type) && (t.url === null || isString(t.url)) &&
  (!TILED.has(t.type) || [t.min_zoom, t.max_zoom, t.tile_size].every(isNumber)) &&
  (t.temporal === "static" || t.temporal === "daily" || t.temporal === "subdaily") && (t.temporal !== "daily" || isNumber(t.lag_days)) &&
  (t.temporal !== "subdaily" || ([10, 15, 30].includes(t.step_minutes as number) && isNumber(t.lag_minutes) && isNumber(t.max_age_minutes))) &&
  (t.lon_band === undefined || t.lon_band === null || isBand(t.lon_band));

/** A layer states its date, unless it is a daily layer whose date the browser computes. */
const isDated = (l: Record<string, unknown>): boolean =>
  isString(l.data_date) || (l.data_date === null && isObject(l.tiles) && (l.tiles.temporal === "daily" || l.tiles.temporal === "subdaily"));

/** Every field the globe and the layer cards read, so a malformed file shows the error box, not a blank page. */
const isLayer = (l: unknown): boolean =>
  isObject(l) && [l.id, l.title, l.origin, l.producer, l.licence, l.attribution].every(isString) &&
  typeof l.opacity === "number" && LIGHTING.has(l.lighting as string) && CATEGORIES.has(l.category as string) &&
  isDated(l) && isTiles(l.tiles) && isLegendSpec(l.legend) && Array.isArray(l.made_by) && l.made_by.every(isNumber) &&
  (l.resolution_m === null || isNumber(l.resolution_m)) && (l.part_of === undefined || l.part_of === null || isString(l.part_of)) &&
  (l.ask_first === undefined || typeof l.ask_first === "boolean") &&
  (l.with_key === undefined || l.with_key === null || (isObject(l.with_key) && isString(l.with_key.url) && isString(l.with_key.caveat)));

/** Every part names a layer in the file that is not itself a part, or it would never be listed or switched on. */
function partsHaveWholes(layers: readonly { id: string; part_of?: string | null }[]): boolean {
  const wholes = new Set(layers.filter((l) => !l.part_of).map((l) => l.id));
  return layers.every((l) => !l.part_of || wholes.has(l.part_of));
}

export const isRegistry: Guard<LayerRegistry> = (v): v is LayerRegistry =>
  isObject(v) && Array.isArray(v.layers) && v.layers.every(isLayer) && partsHaveWholes(v.layers as { id: string; part_of?: string | null }[]);

const SEES = new Set(["optical", "radar", "atmosphere", "altimetry"]);
const GROUPS = new Set(["copernicus", "partner"]);

const isSatellite = (s: unknown): boolean =>
  isObject(s) && typeof s.norad === "number" && typeof s.age_limit_days === "number" && isString(s.name) &&
  isString(s.status) && typeof s.draws_footprint === "boolean" && (isObject(s.omm) || (s.omm === null && s.missing_elements === true)) &&
  isObject(s.swath) && isString(s.swath.kind) && isString(s.swath.instrument) && typeof s.swath.daylight_only === "boolean" &&
  SEES.has(s.swath.sees as string) && GROUPS.has(s.group as string);

/** Without both terms the predicted orbit error is NaN and no pass could ever be marked MAY MISS. */
const isErrorModel = (e: unknown): boolean => isObject(e) && isNumber(e.e0_km) && isNumber(e.growth_km_per_day);

export const isElements: Guard<ElementsFile> = (v): v is ElementsFile =>
  isObject(v) && Array.isArray(v.satellites) && isErrorModel(v.error_model) && v.satellites.every(isSatellite);

const isRgb = (v: unknown): boolean => Array.isArray(v) && v.length === 3 && v.every((c) => Number.isInteger(c) && c >= 0 && c <= 255);

const isColorMap = (m: unknown): boolean =>
  isObject(m) && isString(m.title) && isString(m.units) && Array.isArray(m.entries) && m.entries.length > 0 &&
  m.entries.every((e) => isObject(e) && isRgb(e.rgb) && isString(e.label));

export const isLegends: Guard<LegendsFile> = (v): v is LegendsFile =>
  isObject(v) && isObject(v.colormaps) &&
  Object.values(v.colormaps).every((c) => isObject(c) && Array.isArray(c.maps) && c.maps.every(isColorMap));

export const isAnyObject: Guard<Record<string, unknown>> = (v): v is Record<string, unknown> => isObject(v);

/** A path under public/data, resolved against the page so the site works under any base path. */
export const dataUrl = (path: string): string => new URL(`data/${path}`, document.baseURI).toString();

export async function fetchJson<T>(url: string, guard: Guard<T>, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal, credentials: "omit" });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const body: unknown = await response.json();
  if (!guard(body)) throw new Error(`${url}: unexpected shape`);
  return body;
}

export function useJson<T>(path: string, guard: Guard<T>): Loaded<T> {
  const [state, setState] = useState<Loaded<T>>({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchJson(dataUrl(path), guard, controller.signal)
      .then((data) => setState({ status: "ready", data }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({ status: "error", message: error instanceof Error ? error.message : String(error) });
      });
    return () => controller.abort();
  }, [path, guard]);
  return state;
}
