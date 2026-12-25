// Where the guided tour's ring and card go (Tutorial.tsx), worked out from what is on screen. Boxes are in CSS pixels
// from the top left of the globe's view. The card never covers what it points at, nor the search and the tabs: in a
// wide window it stands beside their column, on a phone at the foot. Where a window is too short for that, it keeps
// just enough height for its buttons and a line, and its words scroll.

export interface Box { left: number; top: number; width: number; height: number }

/** Between the card and what it keeps clear of. */
export const GAP = 10;
/** The least the card is given: its row of buttons and a line of its words (400 % zoom leaves no more). */
export const MIN_CARD_H = 84;
/** Under this the card shows too little at once, so a step points at a smaller part of a tall thing instead. */
export const EASY_CARD_H = 108;

const right = (b: Box) => b.left + b.width;
const bottom = (b: Box) => b.top + b.height;

export const grow = (b: Box, by: number): Box => ({ left: b.left - by, top: b.top - by, width: b.width + 2 * by, height: b.height + 2 * by });

/** The part of ``b`` inside ``frame``; null when none of it is. */
export function clip(b: Box, frame: Box): Box | null {
  const left = Math.max(b.left, frame.left), top = Math.max(b.top, frame.top);
  const width = Math.min(right(b), right(frame)) - left, height = Math.min(bottom(b), bottom(frame)) - top;
  return width > 0 && height > 0 ? { left, top, width, height } : null;
}

/** Where ``b`` will be once the panel it is in has come to rest: ``drawn`` is the panel as an animation has it now,
 * moved or scaled, and ``rest`` its place without one. */
export function atRest(b: Box, drawn: Box, rest: Box): Box {
  const scale = drawn.height > 0 && rest.height > 0 ? drawn.height / rest.height : 1;
  return { left: rest.left + (b.left - drawn.left) / scale, top: rest.top + (b.top - drawn.top) / scale, width: b.width / scale, height: b.height / scale };
}

/** The first of ``parts``, from the whole thing to its smallest part, that leaves the card easy room under it on a
 * phone; the smallest when none does. */
export function partThatFits(parts: readonly Box[], area: Box): number {
  const i = parts.findIndex((p) => bottom(area) - bottom(p) - GAP >= EASY_CARD_H);
  return i < 0 ? parts.length - 1 : i;
}

export interface Placing {
  /** What the step points at; null for the globe, which is everywhere. */
  target: Box | null;
  /** The search and the tabs (and, in a wide window, the drawer under them). */
  column: Box;
  /** Where the card may stand: under the header, above what stays at the foot. */
  area: Box;
  /** The card's height with all its words showing. */
  natural: number;
  /** A phone's layout: one column, the card across it at the foot. */
  narrow: boolean;
}

export interface Placed { left: number; top: number; maxHeight: number; /** Its words do not all fit: they scroll. */ scrolls: boolean }

export function placeCard({ target, column, area, natural, narrow }: Placing): Placed {
  const beside = !narrow && target !== null;
  const ceiling = beside ? area.top : Math.max(area.top, bottom(column) + GAP, narrow && target ? bottom(target) + GAP : 0);
  const maxHeight = Math.min(area.height, Math.max(MIN_CARD_H, bottom(area) - ceiling));
  const height = Math.min(natural, maxHeight);
  const foot = bottom(area) - height;
  // Whole pixels: a list scrolled by a fraction of one does not nudge the card.
  return {
    left: Math.round(beside ? right(column) + GAP : area.left),
    top: Math.round(beside ? Math.max(area.top, Math.min(target.top, foot)) : foot),
    maxHeight: Math.floor(maxHeight),
    scrolls: natural > maxHeight,
  };
}
