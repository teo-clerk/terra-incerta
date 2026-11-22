// The span of time each phase 4 family has data for (fusion phase 4, stage 6), from the same rules that decide what
// each draws at the clock's time (the plan's clock table): the clock's popover names the families that have nothing
// at the thumb's time, rather than leaving the globe silently empty there.

import type { FamilySpan } from "../feeds/spans";
import { formatDate } from "../lib/format";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const LAUNCH_BEFORE_MS = 14 * DAY_MS;
const LAUNCH_AFTER_MS = DAY_MS;
const PERIMETER_MS = 2 * DAY_MS;
const FIRE_AFTER_MS = DAY_MS;

const hhmm = (ms: number) => new Date(ms).toISOString().slice(11, 16);

/** A launch is drawn while the clock is up to 14 days before it and a day after it. */
export function launchSpan(launches: readonly { netMs: number }[]): FamilySpan | null {
  if (launches.length === 0) return null;
  const nets = launches.map((l) => l.netMs);
  const first = Math.min(...nets), last = Math.max(...nets);
  return { label: "launches", fromMs: first - LAUNCH_BEFORE_MS, toMs: last + LAUNCH_AFTER_MS,
    covers: `the launches from ${formatDate(new Date(first))} to ${formatDate(new Date(last))}` };
}

/** Perimeters are a snapshot: drawn within two days of their file's time. */
export const perimeterSpan = (trueAtMs: number): FamilySpan => ({
  label: "mapped perimeters", fromMs: trueAtMs - PERIMETER_MS, toMs: trueAtMs + PERIMETER_MS,
  covers: `the perimeters of ${formatDate(new Date(trueAtMs))}`,
});

/** A fire is drawn from its first detection to a day after its last. */
export function fireSpan(fires: readonly { firstMs: number; lastMs: number }[], trueAtMs: number): FamilySpan | null {
  if (fires.length === 0) return null;
  let from = Number.POSITIVE_INFINITY, to = Number.NEGATIVE_INFINITY;
  for (const f of fires) { from = Math.min(from, f.firstMs); to = Math.max(to, f.lastMs); }
  return { label: "fire detections", fromMs: from, toMs: to + FIRE_AFTER_MS,
    covers: `the 24 hours to ${hhmm(trueAtMs)} UTC on ${formatDate(new Date(trueAtMs))}` };
}

/** A cyclone is drawn from its first track point to its last forecast point. */
export function cycloneSpan(cyclones: readonly { trackMs: readonly number[]; forecastMs: readonly number[] }[]): FamilySpan | null {
  const times = cyclones.flatMap((c) => [...c.trackMs, ...c.forecastMs]);
  if (times.length === 0) return null;
  const from = Math.min(...times), to = Math.max(...times);
  return { label: "cyclone forecasts", fromMs: from, toMs: to,
    covers: `the tracks and forecasts from ${formatDate(new Date(from))} to ${formatDate(new Date(to))}` };
}
