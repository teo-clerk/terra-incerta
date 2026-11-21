// Legends from the registry: a GIBS colormap becomes a colour ramp with its end labels, a class table a list of
// swatches. The same entries are the palette a tile pixel is read against (value.ts), so the key and the readout can
// never disagree.

import type { LegendClass, LegendSpec, LegendsFile } from "../lib/types";

/** Gradient stops kept from a colormap of up to a few hundred entries: enough to look smooth, few enough to read. */
export const MAX_STOPS = 24;

export type LegendView =
  | { kind: "ramp"; title: string; units: string; stops: string[]; gradient: string; minLabel: string; maxLabel: string }
  | { kind: "classes"; title: string; classes: LegendClass[]; typical: boolean };

export type PaletteEntry = { rgb: [number, number, number]; label: string; map: string; units: string };

const rgbCss = ([r, g, b]: [number, number, number]) => `rgb(${r}, ${g}, ${b})`;

function thin<T>(items: readonly T[], max: number): T[] {
  if (items.length <= max) return [...items];
  return Array.from({ length: max }, (_, i) => items[Math.round((i * (items.length - 1)) / (max - 1))]);
}

/** One view per colour map in the layer's legend; null when the legend names a colormap this page does not have. */
export function legendViews(spec: LegendSpec | null, legends: LegendsFile | null): LegendView[] | null {
  if (!spec) return null;
  if (spec.type === "classes") return [{ kind: "classes", title: "Key", classes: spec.classes, typical: spec.typical }];
  const cmap = spec.colormap && legends ? legends.colormaps[spec.colormap] : undefined;
  if (!cmap) return null;
  return cmap.maps.map((m) => {
    const stops = thin(m.entries, MAX_STOPS).map((e) => rgbCss(e.rgb));
    return {
      kind: "ramp" as const,
      title: m.title,
      units: m.units,
      stops,
      gradient: `linear-gradient(to right, ${stops.join(", ")})`,
      minLabel: m.min_label ?? m.entries[0].label,
      maxLabel: m.max_label ?? m.entries[m.entries.length - 1].label,
    };
  });
}

const hexRgb = (hex: string): [number, number, number] =>
  [Number.parseInt(hex.slice(1, 3), 16), Number.parseInt(hex.slice(3, 5), 16), Number.parseInt(hex.slice(5, 7), 16)];

/** The colours a tile pixel is matched against, or null when this layer's colours are not a palette. */
export function paletteOf(spec: LegendSpec | null, legends: LegendsFile | null): PaletteEntry[] | null {
  if (!spec || spec.typical) return null;
  if (spec.type === "classes") return spec.classes.map((c) => ({ rgb: hexRgb(c.colour), label: c.label, map: "", units: "" }));
  const cmap = spec.colormap && legends ? legends.colormaps[spec.colormap] : undefined;
  if (!cmap) return null;
  return cmap.maps.flatMap((m) => m.entries.map((e) => ({ rgb: e.rgb, label: e.label, map: m.title, units: m.units })));
}
