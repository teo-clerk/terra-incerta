// The ways of seeing a scene: which files each one reads, and how stored numbers become reflectance and colour.
// Pure, and shared by the worker (drawing), the page (the key) and the value under the cursor, so none of them
// can disagree about what a colour means.

import type { AssetRole, Scene } from "./stac";

export type Mode = "true" | "vegetation" | "infrared" | "severity";
/** The views of one scene, as the point card offers them. */
export const MODE_ORDER: readonly Mode[] = ["true", "vegetation", "infrared"];
/** The views of a fire's two scenes: each picture side by side, or the burn severity between them. */
export const PAIR_MODE_ORDER: readonly Mode[] = ["true", "infrared", "severity"];

export interface ModeSpec {
  /** Files read: the picture or the bands first (the first sets the zoom levels), the cloud mask last. */
  assets: readonly AssetRole[];
  /** Where the mask has no evidence of the ground, the view is hatched rather than drawn: an index of a cloud
   * says nothing about the ground. Pictures (true colour, infrared) show clouds as they are. */
  masked: boolean;
  /** Drawn from two scenes of one tile: the same files are read from the picture before too. */
  pair?: boolean;
}

export const MODES: Readonly<Record<Mode, ModeSpec>> = {
  true: { assets: ["visual"], masked: false },
  // NDVI from red (B04) and near-infrared (B08), both 10 m.
  vegetation: { assets: ["red", "nir", "scl"], masked: true },
  // Shortwave infrared (B12), narrow near-infrared (B8A) and red (B04) as red, green and blue, at 20 m.
  infrared: { assets: ["swir22", "nir08", "red"], masked: false },
  // The drop in burn ratio from narrow near-infrared (B8A) and shortwave infrared (B12), both 20 m, between two
  // scenes; masked where either scene's mask has no evidence.
  severity: { assets: ["nir08", "swir22", "scl"], masked: true, pair: true },
};

/** What each file must hold, checked against its header before a byte of it is drawn. */
export const LAYOUT: Readonly<Record<AssetRole, { samples: number; bytesPerSample: 1 | 2 }>> = {
  visual: { samples: 3, bytesPerSample: 1 },
  scl: { samples: 1, bytesPerSample: 1 },
  red: { samples: 1, bytesPerSample: 2 },
  nir: { samples: 1, bytesPerSample: 2 },
  nir08: { samples: 1, bytesPerSample: 2 },
  swir22: { samples: 1, bytesPerSample: 2 },
};

export const isMask = (role: AssetRole): boolean => role === "scl";

/** The files a mode needs that the scene lacks; none means the mode can be drawn. */
export function missingAssets(scene: Scene, mode: Mode): AssetRole[] {
  return MODES[mode].assets.filter((r) => !scene.assets[r]);
}

/** Metres per pixel of the finest picture a mode makes from this scene: its coarsest band, the mask aside. */
export function finestM(scene: Scene, mode: Mode): number {
  return Math.max(...MODES[mode].assets.filter((r) => !isMask(r)).map((r) => scene.assets[r]?.affine.res ?? 10));
}

export const reflectance = (dn: number, scale: number, offset: number): number => dn * scale + offset;

/** Below this summed reflectance (deep shadow, still water) red and near-infrared are noise: no NDVI is given. */
const TOO_DARK = 0.01;

/** (NIR − red) / (NIR + red). Reflectance below zero (the offset over dark water) counts as zero, so the index
 * stays within −1 … 1; null where the ground is too dark to say. */
export function ndvi(red: number, nir: number): number | null {
  const r = Math.max(0, red), n = Math.max(0, nir);
  if (r + n < TOO_DARK) return null;
  return (n - r) / (n + r);
}

/** Infrared picture: reflectance 0 … 0.5 onto 0 … 255, with a gamma that lifts the shadows a little. Leaves (0.3 to
 * 0.45 in near-infrared) stay below white, so soil and scars keep their tones beside them. Fixed, never adjusted to
 * the scene, so the same ground looks the same in any scene. */
export const STRETCH_MAX = 0.5;
const GAMMA = 1.2;

export function stretch(refl: number): number {
  return Math.round(255 * Math.min(1, Math.max(0, refl / STRETCH_MAX)) ** (1 / GAMMA));
}

const stretchLuts = new Map<string, Uint8Array>();

/** The stretch for every stored 16-bit number, built once per scale and offset. */
export function stretchLut(scale: number, offset: number): Uint8Array {
  const key = `${scale}|${offset}`;
  const hit = stretchLuts.get(key);
  if (hit) return hit;
  const lut = new Uint8Array(65536);
  for (let dn = 0; dn < lut.length; dn++) lut[dn] = stretch(reflectance(dn, scale, offset));
  stretchLuts.set(key, lut);
  return lut;
}

/** Two-pixel diagonal stripes every eight pixels. Cesium's 256 px tiles start on the period, so the stripes run
 * on unbroken across tile seams. */
export const hatchAt = (px: number, py: number): boolean => ((px + py) & 7) < 2;
export const HATCH_STRIPE: readonly number[] = [214, 214, 214, 210];
export const HATCH_GAP: readonly number[] = [20, 20, 20, 120];

/** The scene classification layer's own names for its classes (Sentinel-2 L2A, classes 0–11). */
export const SCL_WORDS: readonly string[] = [
  "no data", "saturated or defective", "dark area or cast shadow", "cloud shadow", "vegetation", "not vegetated",
  "water", "unclassified", "cloud, medium probability", "cloud, high probability", "thin cirrus", "snow or ice",
];
