// The span of time each phase 4 family has data for (fusion phase 4, stage 6), from the same rules that decide what
// each draws at the clock's time (the plan's clock table): the clock's popover names the families that have nothing
// at the thumb's time, rather than leaving the globe silently empty there.

import type { FamilySpan } from "../feeds/spans";
import { formatDate } from "../lib/format";
import {
  CYCLONE_TRACKLESS_WITHIN_MS as TRACKLESS_WITHIN_MS, FIRE_SHOWN_AFTER_LAST_MS as SHOWN_AFTER_LAST_MS, FLOOD_FILE_TRUSTED_MS, FLOOD_SHOWN_FOR_MS,
  LAUNCH_SHOWN_AFTER_MS as LAUNCH_SEEN_AHEAD_MS, LAUNCH_SHOWN_BEFORE_MS as LAUNCH_KEPT_AFTER_MS, PERIMETER_SHOWN_WITHIN_MS as SHOWN_WITHIN_MS,
} from "./clockRules";

const hhmm = (ms: number) => new Date(ms).toISOString().slice(11, 16);

/** A launch is drawn while the clock is up to 14 days before it and a day after it. */
export function launchSpan(launches: readonly { netMs: number }[]): FamilySpan | null {
  if (launches.length === 0) return null;
  const nets = launches.map((l) => l.netMs);
  const first = Math.min(...nets), last = Math.max(...nets);
  return { label: "launches", fromMs: first - LAUNCH_SEEN_AHEAD_MS, toMs: last + LAUNCH_KEPT_AFTER_MS,
    covers: `the launches from ${formatDate(new Date(first))} to ${formatDate(new Date(last))}` };
}

/** Perimeters are a snapshot: drawn within two days of their file's time. */
export const perimeterSpan = (trueAtMs: number): FamilySpan => ({
  label: "mapped perimeters", fromMs: trueAtMs - SHOWN_WITHIN_MS, toMs: trueAtMs + SHOWN_WITHIN_MS,
  covers: `the perimeters of ${formatDate(new Date(trueAtMs))}`,
});

/** "on 18 Nov 2026", or "from 18 Nov 2026 to 11 Dec 2026": the days some images span. */
export function imagedWords(images: readonly number[]): string {
  const first = formatDate(new Date(Math.min(...images))), last = formatDate(new Date(Math.max(...images)));
  return first === last ? `on ${first}` : `from ${first} to ${last}`;
}

/** A flood extent is drawn from its image's time for 90 days, and none once the file is a week old. */
export function floodSpan(floods: readonly { imagedMs: number }[], trueAtMs: number): FamilySpan | null {
  if (floods.length === 0) return null;
  const images = floods.map((f) => f.imagedMs);
  return { label: "observed flood extents", fromMs: Math.min(...images),
    toMs: Math.min(Math.max(...images) + FLOOD_SHOWN_FOR_MS, trueAtMs + FLOOD_FILE_TRUSTED_MS),
    covers: `the areas imaged ${imagedWords(images)}` };
}

/** A fire is drawn from its first detection to a day after its last. */
export function fireSpan(fires: readonly { firstMs: number; lastMs: number }[], trueAtMs: number): FamilySpan | null {
  if (fires.length === 0) return null;
  let from = Number.POSITIVE_INFINITY, to = Number.NEGATIVE_INFINITY;
  for (const f of fires) { from = Math.min(from, f.firstMs); to = Math.max(to, f.lastMs); }
  return { label: "fire detections", fromMs: from, toMs: to + SHOWN_AFTER_LAST_MS,
    covers: `the 24 hours to ${hhmm(trueAtMs)} UTC on ${formatDate(new Date(trueAtMs))}` };
}

/** A cyclone is drawn from its first track point to its last forecast point; one with no track, within a day of its file. */
export function cycloneSpan(cyclones: readonly { trackMs: readonly number[]; forecastMs: readonly number[]; fileTrueAtMs: number }[]): FamilySpan | null {
  const times = cyclones.flatMap((c) => {
    if (c.trackMs.length + c.forecastMs.length === 0) return [c.fileTrueAtMs - TRACKLESS_WITHIN_MS, c.fileTrueAtMs + TRACKLESS_WITHIN_MS];
    return c.forecastMs.length > 0 ? [...c.trackMs, ...c.forecastMs] : [...c.trackMs, c.fileTrueAtMs + TRACKLESS_WITHIN_MS];
  });
  if (times.length === 0) return null;
  const from = Math.min(...times), to = Math.max(...times);
  return { label: "cyclone forecasts", fromMs: from, toMs: to,
    covers: `the tracks and forecasts from ${formatDate(new Date(from))} to ${formatDate(new Date(to))}` };
}
