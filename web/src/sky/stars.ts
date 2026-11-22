// Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/sky/stars.js
// Changes: TypeScript; stars decode to plain objects for drawing into canvases (not a GPU vertex buffer); the pack is
// validated before use.
//
// The stars' looks, from the Yale Bright Star Catalogue pack (public/data/sky/bright_stars.json: a flat
// [raDeg, decDeg, vmag, bv, …] list in ICRF/J2000). Each star is a small Gaussian dot sized in CSS pixels, so it stays
// a point and not a disc.

/** Brightness reference; fainter catalogue stars are drawn like it. */
export const STAR_LIMIT_MAGNITUDE = 6.5;
/** Gaussian σ of the faintest star, CSS pixels. */
export const STAR_MIN_SIGMA_PX = 0.55;
/** Gaussian σ cap for the brightest star, CSS pixels. */
export const STAR_MAX_SIGMA_PX = 1.35;
/** Peak opacity of the faintest star. */
export const STAR_MIN_ALPHA = 0.22;
/** B−V for stars the catalogue gives no colour (a solar-type white). */
const STAR_DEFAULT_BV = 0.6;
const DEG = Math.PI / 180;
// Fraction of the colour kept: the eye sees all but the most extreme stars as nearly white, and saturated dots read as
// markers on the globe.
const COLOR_SATURATION = 0.55;

export type Vec3 = readonly [number, number, number];

export interface StarPack {
  meta: Record<string, unknown>;
  stars: (number | null)[];
}

export interface Star {
  /** Unit vector, ICRF/J2000. */
  dir: Vec3;
  sigmaPx: number;
  alpha: number;
  rgb: Vec3;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** ICRF unit vector for J2000 right ascension and declination in degrees. */
export function raDecToUnitVector(raDeg: number, decDeg: number): Vec3 {
  const ra = raDeg * DEG, dec = decDeg * DEG;
  const cosDec = Math.cos(dec);
  return [cosDec * Math.cos(ra), cosDec * Math.sin(ra), Math.sin(dec)];
}

/** Perceived brightness relative to the limit magnitude: flux grows 2.512× per magnitude, and the square root keeps
 * Sirius-to-6.5 (about 1,600×) in a range a screen can show without bright stars turning into discs. */
export function starBrightness(vmag: number): number {
  const magnitude = Number.isFinite(vmag) ? vmag : STAR_LIMIT_MAGNITUDE;
  return 10 ** (-0.2 * (Math.min(magnitude, STAR_LIMIT_MAGNITUDE) - STAR_LIMIT_MAGNITUDE));
}

/** The dot for a visual magnitude: σ in CSS pixels and peak opacity. Faint stars keep the smallest size and fade;
 * bright ones saturate and grow slowly. */
export function starAppearance(vmag: number): { sigmaPx: number; alpha: number } {
  const brightness = starBrightness(vmag);
  return {
    sigmaPx: clamp(STAR_MIN_SIGMA_PX * brightness ** 0.3, STAR_MIN_SIGMA_PX, STAR_MAX_SIGMA_PX),
    alpha: clamp(STAR_MIN_ALPHA * brightness, STAR_MIN_ALPHA, 1),
  };
}

/** Effective temperature from B−V (Ballesteros 2012). */
export function bvToTemperature(bv: number | null): number {
  const index = clamp(bv !== null && Number.isFinite(bv) ? bv : STAR_DEFAULT_BV, -0.4, 2.0);
  return 4600 * (1 / (0.92 * index + 1.7) + 1 / (0.92 * index + 0.62));
}

/** Black-body colour of a temperature, sRGB 0..1 (Helland's fit). */
function temperatureToRgb(kelvin: number): Vec3 {
  const t = clamp(kelvin, 1000, 40000) / 100;
  const red = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592;
  const green = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492;
  const blue = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return [clamp(red, 0, 255) / 255, clamp(green, 0, 255) / 255, clamp(blue, 0, 255) / 255];
}

/** Display colour for a B−V index: the black-body hue, desaturated towards white and normalised so the brightest
 * channel is 1 (brightness belongs to the magnitude alone). */
export function bvToRgb(bv: number | null): Vec3 {
  const [r, g, b] = temperatureToRgb(bvToTemperature(bv)).map((c) => 1 - COLOR_SATURATION + COLOR_SATURATION * c);
  const peak = Math.max(r, g, b);
  return [r / peak, g / peak, b / peak];
}

/** A pack as the site serves it: positions and magnitudes are numbers; a colour may be missing (null). */
/** No bright-star catalogue comes near this many entries (the Yale one has 9,096). */
const MAX_STARS = 20_000;
const within = (v: unknown, lo: number, hi: number): boolean => typeof v === "number" && v >= lo && v <= hi;

export function isStarPack(value: unknown): value is StarPack {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const { meta, stars } = value as { meta?: unknown; stars?: unknown };
  if (typeof meta !== "object" || meta === null || !Array.isArray(stars) || stars.length % 4 !== 0) return false;
  if (stars.length > 4 * MAX_STARS) return false;
  for (let i = 0; i < stars.length; i += 4) {
    // Right ascension and declination in degrees, V magnitude, and B−V (absent for a few stars).
    if (!within(stars[i], 0, 360) || !within(stars[i + 1], -90, 90) || !within(stars[i + 2], -5, 15)) return false;
    if (stars[i + 3] !== null && !within(stars[i + 3], -1, 7)) return false;
  }
  return true;
}

export function decodeStars(pack: StarPack): Star[] {
  const out: Star[] = [];
  for (let i = 0; i < pack.stars.length; i += 4) {
    const [ra, dec, vmag, bv] = pack.stars.slice(i, i + 4) as [number, number, number, number | null];
    out.push({ dir: raDecToUnitVector(ra, dec), ...starAppearance(vmag), rgb: bvToRgb(bv) });
  }
  return out;
}
