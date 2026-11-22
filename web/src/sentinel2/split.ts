// The divider's arithmetic. A range input's thumb centre runs from half a thumb in from one edge to half a thumb in
// from the other, while Cesium splits the globe at a share of its whole width; these keep the two together, so the
// line drawn on the thumb is exactly where one picture gives way to the other.

/** The thumb's width in CSS pixels, a comfortable touch target; styles/globe.css draws it at --split-thumb, which must match. */
export const SPLIT_THUMB = 44;
/** The input's range: about a pixel a step on a laptop screen. */
export const SPLIT_STEPS = 1000;

const clamp = (v: number) => Math.min(SPLIT_STEPS, Math.max(0, v));

/** Where Cesium splits, as a share of the width, for the input's value. */
export function shareOf(value: number, width: number): number {
  if (width <= SPLIT_THUMB) return value / SPLIT_STEPS;
  return (SPLIT_THUMB / 2 + (value / SPLIT_STEPS) * (width - SPLIT_THUMB)) / width;
}

/** The input's value for a share of the width. */
export function valueOf(share: number, width: number): number {
  if (width <= SPLIT_THUMB) return clamp(Math.round(share * SPLIT_STEPS));
  return clamp(Math.round(((share * width - SPLIT_THUMB / 2) / (width - SPLIT_THUMB)) * SPLIT_STEPS));
}

const STEP: Readonly<Record<string, number>> = {
  ArrowRight: 10, ArrowUp: 10, ArrowLeft: -10, ArrowDown: -10, PageUp: 100, PageDown: -100,
};

/** The value a key moves the divider to (a hundredth per arrow, a tenth per page); null for other keys. */
export function stepped(value: number, key: string): number | null {
  if (key === "Home") return 0;
  if (key === "End") return SPLIT_STEPS;
  return key in STEP ? clamp(value + STEP[key]) : null;
}

/** The globes whose divider the visitor has moved since its pictures were laid (usePair.ts forgets it then): from then
 * on it stays where they put it, coming back from severity too. */
export const dividerMoved = new WeakSet<object>();

/** The divider is kept this share of the width from either edge, so both pictures always show. */
const START_EDGE = 0.1;

/** Where the divider starts, as a share of the width, for the box's middle ``x`` pixels from the canvas's left: null
 * (leave it where it is) when that middle is off the screen. */
export function startShare(x: number | null, width: number): number | null {
  if (x === null || !Number.isFinite(x) || !(width > 0) || x < 0 || x > width) return null;
  return Math.min(1 - START_EDGE, Math.max(START_EDGE, x / width));
}

/** A box's middle; its longitudes may run past 180° (a box over the antimeridian), the middle's is brought back. */
export function boxMiddle(r: { west: number; south: number; east: number; north: number }): { lon: number; lat: number } {
  const lon = (r.west + r.east) / 2;
  return { lon: lon > 180 ? lon - 360 : lon < -180 ? lon + 360 : lon, lat: (r.south + r.north) / 2 };
}
