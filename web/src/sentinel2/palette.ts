// Colour ramps for the live picture's index views. The same stops build the worker's lookup table and the key's
// gradient, so a colour on the globe always means what the key says it means.

import { stretch } from "./bands";

export type Rgb = readonly [number, number, number];

export interface RampStop {
  at: number;
  rgb: Rgb;
}

export interface Ramp {
  title: string;
  units: string;
  minLabel: string;
  maxLabel: string;
  stops: readonly RampStop[];
}

/** NDVI from open water to dense leaves: blue below zero, browns for bare ground, greens as leaves thicken. */
export const NDVI_RAMP: Ramp = {
  title: "Vegetation index (NDVI)",
  units: "NDVI",
  minLabel: "−0.2 water",
  maxLabel: "0.9 dense leaves",
  stops: [
    { at: -0.2, rgb: [34, 64, 120] },
    { at: 0, rgb: [112, 96, 82] },
    { at: 0.15, rgb: [170, 138, 92] },
    { at: 0.3, rgb: [212, 196, 108] },
    { at: 0.5, rgb: [134, 182, 74] },
    { at: 0.7, rgb: [52, 132, 50] },
    { at: 0.9, rgb: [12, 72, 34] },
  ],
};

/** The ramp's colour at a value, blended between the stops on either side and held beyond the ends. */
export function rampColour(stops: readonly RampStop[], v: number): [number, number, number] {
  const first = stops[0], last = stops[stops.length - 1];
  if (v <= first.at) return [...first.rgb];
  if (v >= last.at) return [...last.rgb];
  const hi = stops.findIndex((s) => s.at >= v);
  const a = stops[hi - 1], b = stops[hi];
  const t = (v - a.at) / (b.at - a.at);
  return [0, 1, 2].map((k) => Math.round(a.rgb[k] + t * (b.rgb[k] - a.rgb[k]))) as [number, number, number];
}

/** ``n`` RGB entries evenly over the ramp's span, first stop to last: entry i is the colour at its own value. */
export function rampLut(stops: readonly RampStop[], n = 256): Uint8Array {
  const lo = stops[0].at, span = stops[stops.length - 1].at - lo;
  const out = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) out.set(rampColour(stops, lo + (i / (n - 1)) * span), i * 3);
  return out;
}

/** The lookup table entry for a value. */
export function rampIndex(stops: readonly RampStop[], v: number, n = 256): number {
  const lo = stops[0].at, span = stops[stops.length - 1].at - lo;
  return Math.min(n - 1, Math.max(0, Math.round(((v - lo) / span) * (n - 1))));
}

const pct = (x: number) => `${Number((x * 100).toFixed(1))}%`;

/** The key's bar: a left-to-right gradient with each stop at its own place along it. */
export function rampCss(stops: readonly RampStop[]): string {
  const lo = stops[0].at, span = stops[stops.length - 1].at - lo;
  return `linear-gradient(to right, ${stops.map((s) => `rgb(${s.rgb.join(", ")}) ${pct((s.at - lo) / span)}`).join(", ")})`;
}

/** What the infrared picture's colours usually mean. Each swatch is the picture's own stretch of typical surface
 * reflectance in shortwave infrared (B12), narrow near-infrared (B8A) and red (B04), so it is the colour such
 * ground really takes, within the spread of real surfaces. */
export const INFRARED_KEY: readonly { label: string; reflectance: readonly [number, number, number]; rgb: [number, number, number] }[] = ([
  { label: "Vegetation", reflectance: [0.08, 0.35, 0.04] },
  { label: "Bare soil, rock, towns", reflectance: [0.3, 0.3, 0.2] },
  { label: "Fresh burn scar", reflectance: [0.2, 0.1, 0.05] },
  { label: "Water", reflectance: [0.01, 0.01, 0.03] },
  { label: "Snow and ice", reflectance: [0.05, 0.8, 0.9] },
  { label: "Active fire, hot lava", reflectance: [1, 0.3, 0.1] },
] as const).map((k) => ({ ...k, rgb: k.reflectance.map(stretch) as [number, number, number] }));
