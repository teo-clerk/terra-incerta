// The one rule for pictures that change every few minutes (fusion phase 5): show the newest frame at or before the
// clock, never one the source cannot have published yet, and never one too old to stand for the clock's time. A frame
// that failed to load is remembered as missing, and the one before it shows instead.

import { formatDate, formatTime } from "../lib/format";

const MINUTE_MS = 60_000;
const HOUR_MINUTES = 60;
const EMPTY: ReadonlySet<number> = new Set();

/** Every frame step (10, 15 or 30 minutes) is a whole number of these, so a clock rounded down to it changes at
 * every frame boundary and no more often. */
export const FRAME_GRAIN_MS = 5 * MINUTE_MS;

export interface FrameRule {
  /** Frames are whole steps of this many minutes from midnight UTC (10, 15 or 30: each divides a day). */
  stepMinutes: number;
  /** How long after its time a source publishes a frame. */
  lagMinutes: number;
  /** Older than this at the clock's time, a frame no longer stands for it. */
  maxAgeMinutes: number;
}

/** The frame (ms) to show at ``clockMs``, given the time now and the frames known to be missing; null for none. */
export function frameAt(rule: FrameRule, clockMs: number, nowMs: number, missing: ReadonlySet<number> = EMPTY): number | null {
  const step = rule.stepMinutes * MINUTE_MS;
  if (!(step > 0) || !Number.isFinite(clockMs) || !Number.isFinite(nowMs)) return null;
  const newest = Math.min(clockMs, nowMs - rule.lagMinutes * MINUTE_MS);
  const oldest = clockMs - rule.maxAgeMinutes * MINUTE_MS;
  for (let frame = Math.floor(newest / step) * step; frame >= oldest; frame -= step) {
    if (!missing.has(frame)) return frame;
  }
  return null;
}

/** A frame's time as the tile urls take it: "2026-11-22T13:00:00Z". */
export const frameToken = (frameMs: number): string => `${new Date(frameMs).toISOString().slice(0, 19)}Z`;

function minutesWords(minutes: number): string {
  const h = Math.floor(minutes / HOUR_MINUTES), m = minutes % HOUR_MINUTES;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** "Frame of 12:20 UTC, 1 h 20 min before the clock", with the date when it is another day than the clock's, and
 * the missing frame stepped over when there was one. */
export function frameWords(frameMs: number, clockMs: number, missingMs: number | null = null): string {
  const frame = new Date(frameMs);
  const day = frame.toISOString().slice(0, 10) === new Date(clockMs).toISOString().slice(0, 10) ? "" : ` on ${formatDate(frame)}`;
  const minutes = Math.round((clockMs - frameMs) / MINUTE_MS);
  const when = minutes <= 0 ? "at the clock's time" : `${minutesWords(minutes)} before the clock`;
  const gap = missingMs === null ? "" : ` (no frame at ${formatTime(new Date(missingMs))})`;
  return `Frame of ${formatTime(frame)} UTC${day}, ${when}${gap}`;
}
