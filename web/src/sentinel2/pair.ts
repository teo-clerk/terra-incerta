// When to look for a fire's two pictures: after, from its first report to now; before, from 60 days to 2 days
// ahead of that report, since a fire is often reported a day or two after it starts. Both must come from the same
// tile (grid:code), so their pixels line up and the drop in burn ratio is computed pixel by pixel. Pure.

import type { Scene } from "./stac";

const DAY_MS = 86_400_000;
export const BEFORE_DAYS = 60;
export const GAP_DAYS = 2;

export interface DateWindow {
  from: Date;
  to: Date;
}

/** The two windows; a first report the clock has not reached leaves no time after it. */
export function pairWindows(firstReport: Date, now: Date): { after: DateWindow; before: DateWindow } {
  const first = Math.min(firstReport.getTime(), now.getTime());
  return {
    after: { from: new Date(first), to: now },
    before: { from: new Date(first - BEFORE_DAYS * DAY_MS), to: new Date(first - GAP_DAYS * DAY_MS) },
  };
}

/** The scenes on the same tile, in the same projection, as ``of``: the pixels of both line up. */
export const onTile = (scenes: readonly Scene[], of: Scene): Scene[] =>
  scenes.filter((s) => s.gridCode === of.gridCode && s.epsg === of.epsg);

/** The scenes taken inside a window: the catalogue's answer is checked, not trusted to keep to what was asked. */
export const takenIn = (scenes: readonly Scene[], w: DateWindow): Scene[] =>
  scenes.filter((s) => s.taken.getTime() >= w.from.getTime() && s.taken.getTime() <= w.to.getTime());
