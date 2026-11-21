// Colour contrast as WCAG 2 defines it, for the tests that hold the stylesheets to it: text on a glass panel is laid
// over the worst picture the globe can put behind it (white snow or cloud) before its contrast is measured.

export type Rgb = readonly [number, number, number];

export interface Colour {
  rgb: Rgb;
  alpha: number;
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
/** rgb()/rgba() with commas or spaces, and an optional opacity as a number or a percentage. */
const FUNCTIONAL = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*(?:[,/]\s*([\d.]+)(%?))?\s*\)$/i;

/** A hex or rgb()/rgba() colour; null for anything else (a named colour, a variable, a malformed value). */
export function parseColour(text: string): Colour | null {
  const value = text.trim();
  const hex = HEX.exec(value);
  if (hex) {
    const digits = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join("") : hex[1];
    const channel = (i: number) => Number.parseInt(digits.slice(i * 2, i * 2 + 2), 16);
    return { rgb: [channel(0), channel(1), channel(2)], alpha: 1 };
  }
  const fn = FUNCTIONAL.exec(value);
  if (!fn) return null;
  const rgb = [fn[1], fn[2], fn[3]].map(Number);
  if (rgb.some((c) => c > 255)) return null;
  const alpha = fn[4] === undefined ? 1 : Number(fn[4]) / (fn[5] === "%" ? 100 : 1);
  return Number.isFinite(alpha) && alpha >= 0 && alpha <= 1 ? { rgb: [rgb[0], rgb[1], rgb[2]], alpha } : null;
}

const linear = (channel: number): number => {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** WCAG 2's relative luminance, 0 for black to 1 for white. */
export function relativeLuminance([r, g, b]: Rgb): number {
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** The contrast ratio between two opaque colours, 1 to 21, in either order. */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** A colour of this opacity laid over an opaque one: what the eye sees, and what contrast is measured on. */
export function over(fg: Rgb, alpha: number, bg: Rgb): Rgb {
  const mix = (f: number, b: number) => f * alpha + b * (1 - alpha);
  return [mix(fg[0], bg[0]), mix(fg[1], bg[1]), mix(fg[2], bg[2])];
}
