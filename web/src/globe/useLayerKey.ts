// Everything the key plate and the point card need about the layer read on top: which layer, its legend and
// palette, the day it shows, and its value at the open point (any screen). The value under a mouse cursor is read
// inside the key plate itself, so moving the mouse re-renders the plate, not the whole globe view.

import { useMemo } from "react";
import { keyLayerOf } from "../layers/choice";
import { legendViews, paletteOf, type LegendView, type PaletteEntry } from "../layers/legend";
import { useValueAt } from "../layers/useValueAt";
import { isLegends, useJson } from "../lib/data";
import { formatDate } from "../lib/format";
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
  dayText: string;
  failing: boolean;
  /** The value at the open point, for its card. */
  here: OverlayHere | null;
} | null;

export function useLayerKey(layers: Layer[] | null, imagery: ImageryState, heightKm: number, point: { lat: number; lon: number } | null): LayerKeyState {
  const legends = useJson("legends.json", isLegends);
  const legendData = legends.status === "ready" ? legends.data : null;
  const layer = useMemo(() => (layers ? keyLayerOf(layers, imagery.enabled, (l) => viewFade(l.min_view_km, heightKm) > 0) : null),
    [layers, imagery.enabled, heightKm]);
  const views = useMemo(() => (layer ? legendViews(layer.legend, legendData) : null), [layer, legendData]);
  const palette = useMemo(() => (layer ? paletteOf(layer.legend, legendData) : null), [layer, legendData]);
  const shown = layer ? imagery.shown[layer.id] ?? null : null;
  const loading = layer ? imagery.loading[layer.id] ?? null : null;
  const day = shown?.day ?? null;
  const atPoint = useValueAt(layer, day, palette, point);
  if (!layer) return null;
  const here = atPoint && day && point
    ? { title: layer.title, day: formatDate(new Date(`${day}T00:00:00Z`)), text: atPoint.text, tileKm: tileKmAt(point.lat, layer.tiles.max_zoom), producer: tileHost(layer) }
    : null;
  return {
    layer, views, keyLoading: legends.status === "loading", palette, day, dayText: whenText(layer, shown, loading),
    failing: imagery.failing[layer.id] ?? false, here,
  };
}
