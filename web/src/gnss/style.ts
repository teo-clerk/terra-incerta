// How a cell of the interference map is drawn (fusion phase 7, stage 4): the band's ink, faded by the scan's age in a
// few steps (the shared rule for a report that ages, uncertainty/ink.ts), so the colours change a handful of times over
// the hours a scan is drawn rather than every frame. A low cell with too few aircraft is drawn as "heard", not as
// clean: with one aircraft always discounted, it could not have been anything but low.

import type { Band, GnssCell } from "./file";

/** Fewer aircraft than this in a low cell are too few to call it low. Provisional, until a daytime scan's counts. */
export const TOO_FEW = 3;
export const FADE_STEPS = 8;

export type Shade = "few" | Band;
export interface CellShade {
  kind: Shade;
  css: string;
  alpha: number;
}

/** The bands' inks: --bad and --warn for the two that say something; the label's white, barely there, for the rest. */
const INK: Record<Shade, { css: string; alpha: number }> = {
  high: { css: "#ff453a", alpha: 0.5 },
  medium: { css: "#ff9f0a", alpha: 0.38 },
  low: { css: "#f5f5f7", alpha: 0.16 },
  few: { css: "#f5f5f7", alpha: 0.08 },
};

export function shadeOf(cell: Pick<GnssCell, "aircraft" | "level">): Shade {
  return cell.level === "low" && cell.aircraft < TOO_FEW ? "few" : cell.level;
}

export function cellShade(cell: Pick<GnssCell, "aircraft" | "level">, fade: number): CellShade {
  const kind = shadeOf(cell);
  return { kind, css: INK[kind].css, alpha: INK[kind].alpha * fade };
}

/** Where a click opens the cell's card rather than the place's: a band that says something. */
export const isOpenable = (cell: Pick<GnssCell, "level">): boolean => cell.level !== "low";

export function steppedAlpha(alpha: number): number {
  return Math.round(Math.min(1, Math.max(0, alpha)) * FADE_STEPS) / FADE_STEPS;
}
