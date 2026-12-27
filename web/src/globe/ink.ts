// The globe's inks: the colours and fonts drawn into the 3D scene (satellite and event marks, their labels, the place
// sign, place names, borders, and the strips the satellites image). CSS cannot reach the canvas, so these are the
// scene's own tokens: the same colours as the stylesheet's (styles/tokens.css), and changed with them.

import type { CatalogueKey } from "../catalogue/tally";

export const INK = {
  /** Camera satellites' strips, and the place marker: --ink-optical. */
  optical: "#ffffff",
  /** Radar satellites' strips: --ink-radar. */
  radar: "#bfb4ff",
  /** Satellites that image, names, borders and labels: --label. */
  label: "#f2f4f8",
  /** Seas and coastlines: --label-2 laid over black space. */
  label2: "#a7abb3",
  /** Satellites that are not imaging (retired, being tested): --label-3 laid over black space. */
  idle: "#7d8186",
  /** The dark outline round every mark and name, so it reads over bright ground: --backdrop. */
  halo: "#000000",
} as const;

/** Each kind of live event's own colour: data inks, each paired with its own glyph shape. */
export const EVENT_INK = {
  storm: "#6fd3ff",
  volcano: "#ff5a36",
  fire: "#ff9a2e",
  ice: "#d4f1ff",
  quake: "#f07ad8",
} as const;

/** The families' own marks (phase 4 on), each paired with its own glyph shape: a launch is an upward chevron. */
export const FAMILY_INK = {
  launch: "#b8f36b",
  /** A mapped fire perimeter's outline, and the hollow flame of one no EONET wildfire matches. */
  perimeter: "#ffc46b",
  /** A flood extent's filled shape, and its mark, a drop over a wave (Copernicus EMS): a water blue, on land. */
  flood: "#55b4ff",
  /** FIRMS's fires: hot dots, sized by strength (the EONET wildfire keeps its flame). */
  detection: "#ff6a4d",
  /** A cyclone's mark (a two-armed spiral), its track and its forecast; its cone is a pale wash of the same ink. */
  cyclone: "#6fd3ff",
  /** A ship's arrow along its heading, or its dot when it gives none (phase 7); at the sea's surface, never in orbit
   * where the catalogue's greens are. */
  ship: "#62f5c4",
  /** An aircraft's outline along its track, or its dot when it gives none (phase 7): a still picture, in a pale
   * lilac no other mark wears. */
  aircraft: "#e2ccff",
  /** A road camera's mark (phase 8): a small camera body with its lens, on the ground, in a soft pink. */
  camera: "#f9a8d4",
} as const;

/** The satellite catalogue's classes (catalogue/tally.ts), each its own data ink: none of them the curated fleet's
 * white or violet, nor an event's colour, so a catalogue point never reads as either. Paired with its name in the
 * Satellites tab and on the card, never colour alone. Starlink, eleven thousand points, is the quietest. */
export const CATALOGUE_INK: Readonly<Record<CatalogueKey, string>> = {
  stations: "#ffd479",
  navigation: "#7be3a4",
  weather: "#7fb2ff",
  observation: "#4fd6c8",
  science: "#d9a6ff",
  geostationary: "#ff9e8a",
  bright: "#c7c7cc",
  starlink: "#8e9cb3",
};

const FACE = "'Inter Variable', system-ui, sans-serif";

export const FONT = {
  /** Satellite and event labels. */
  label: `600 12px ${FACE}`,
  /** The place marker's name. */
  sign: `600 15px ${FACE}`,
  /** Place names, by kind. */
  sea: `500 12px ${FACE}`,
  country: `650 12px ${FACE}`,
  city: `500 12px ${FACE}`,
} as const;

/** "255, 199, 44": a six-digit hex ink as the channels a canvas ``rgb()`` or ``rgba()`` string takes. */
export function channels(hex: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`not a six-digit hex colour: ${hex}`);
  return [m[1], m[2], m[3]].map((h) => Number.parseInt(h, 16)).join(", ");
}
