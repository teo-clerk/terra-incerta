// Everything the key plate and the point card need about the layer read on top: which layer, its legend and
// palette, the day it shows, and its value at the open point (any screen). The value under a mouse cursor is read
// inside the key plate itself, so moving the mouse re-renders the plate, not the whole globe view.

import { useMemo } from "react";
import { keyLayerOf, partsOf } from "../layers/choice";
import { legendViews, paletteOf, type LegendView, type PaletteEntry } from "../layers/legend";
import { useValueAt, type PartShown } from "../layers/useValueAt";
import { isLegends, useJson } from "../lib/data";
import { shownDate } from "../layers/days";
import { tileKmAt } from "../lib/tileSize";
import type { Layer } from "../lib/types";
import type { OverlayHere } from "../place/PointCard";
import { viewFade } from "./cesium";
import { whenText } from "./NowShowing";
import type { ImageryState } from "./useImagery";

/** Who receives the tile request, named for the privacy line: the host of the layer's tiles. */
function tileHost(layer: Layer): string {
  try { return new URL(layer.tiles.url ?? "").hostname; } catch { return "the layer's tile server"; }
}

export type LayerKeyState = {
  layer: Layer;
  /** Null when the key could not be loaded (or has not been yet: see ``keyLoading``). */
  views: LegendView[] | null;
  keyLoading: boolean;
  palette: PaletteEntry[] | null;
  /** The day on screen, which the value is read for (while a new day loads, the old one is still shown). */
  day: string | null;
  /** The parts drawn under its switch, with the frame each shows. */
  parts: PartShown[];
  /** What a reading is for: the whole's day or frame, or the first part's while the whole has none. */
  dayLabel: string | null;
  dayText: string;
  /** Some tiles failed, of the layer or of any of its parts. */
  failing: boolean;
  /** The value at the open point, for its card. */
  here: OverlayHere | null;
} | null;

export function useLayerKey(layers: Layer[] | null, imagery: ImageryState, heightKm: number, point: { lat: number; lon: number } | null,
  clockMs?: number): LayerKeyState {
  const legends = useJson("legends.json", isLegends);
  const legendData = legends.status === "ready" ? legends.data : null;
  const layer = useMemo(() => (layers ? keyLayerOf(layers, imagery.enabled, (l) => viewFade(l.min_view_km, heightKm) > 0) : null),
    [layers, imagery.enabled, heightKm]);
  const views = useMemo(() => (layer ? legendViews(layer.legend, legendData) : null), [layer, legendData]);
  const palette = useMemo(() => (layer ? paletteOf(layer.legend, legendData) : null), [layer, legendData]);
  const shown = layer ? imagery.shown[layer.id] ?? null : null;
  const loading = layer ? imagery.loading[layer.id] ?? null : null;
  const day = shown?.day ?? null;
  const partList = layer && layers ? partsOf(layers, layer.id) : [];
  const parts = partList.map((p) => ({ layer: p, day: imagery.shown[p.id]?.day ?? null }));
  const labelled = [shown, ...partList.map((p) => imagery.shown[p.id] ?? null)].find((s) => Boolean(s?.day)) ?? null;
  const dayLabel = labelled ? shownDate(labelled) : null;
  const atPoint = useValueAt(layer, day, palette, point, parts);
  if (!layer) return null;
  const here = atPoint && dayLabel && point
    ? { title: layer.title, day: dayLabel, text: atPoint.text, tileKm: tileKmAt(point.lat, layer.tiles.max_zoom), producer: tileHost(layer) }
    : null;
  return {
    layer, views, keyLoading: legends.status === "loading", palette, day, parts, dayLabel,
    dayText: whenText(layer, shown, loading, clockMs),
    failing: [layer, ...partList].some((l) => imagery.failing[l.id] ?? false), here,
  };
}
