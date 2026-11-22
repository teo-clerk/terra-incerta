// Which day a daily layer shows, and which frame a layer of frames every few minutes shows. The clock drives both:
// drag the clock's scrubber back a week and every daily layer shows that week's clouds, fires and seas, up to the
// newest day each one has published; a frame layer shows the frame its rule picks (layers/frames.ts). A layer is never
// shown as newer than it is: when the clock is ahead of it, it holds at its latest and says so.

import { formatDate, formatTime } from "../lib/format";
import { frameAt, frameToken, frameWords } from "./frames";

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

type Dated = {
  data_date: string | null;
  tiles: {
    url: string | null; temporal: "static" | "daily" | "subdaily"; lag_days: number;
    step_minutes?: number | null; lag_minutes?: number | null; max_age_minutes?: number | null;
  };
};

/** The frame a frame layer shows: its time (null when none is recent enough), the clock's time it was chosen at, and
 * the newest frame it stepped over as missing. */
export type FrameShown = { ms: number | null; atMs: number; skipped: number | null };
/** ``day`` is the url's {date}, or for a frame layer its {time} ("" for no frame). */
export type Shown = { day: string; latest: boolean; frame?: FrameShown };

export const isoDay = (d: Date): string => d.toISOString().slice(0, 10);

export function shiftDay(day: string, n: number): string {
  return isoDay(new Date(new Date(`${day}T00:00:00Z`).getTime() + n * DAY_MS));
}

/** The newest day a daily layer has published, judged from the wall clock (not the page's clock). */
export function latestDay(layer: Dated, now: Date): string {
  return isoDay(new Date(now.getTime() - layer.tiles.lag_days * DAY_MS));
}

/** The day shown for the clock's day: the clock's day if published, else the latest one; a fixed date otherwise. */
export function dayShown(layer: Dated, clockDay: string, now: Date): Shown {
  if (layer.tiles.temporal !== "daily") return { day: layer.data_date ?? clockDay, latest: false };
  const newest = latestDay(layer, now);
  return clockDay > newest ? { day: newest, latest: true } : { day: clockDay, latest: false };
}

/** What a layer shows at the clock's time: a frame layer's frame, else the day of ``dayShown``. ``missing`` holds
 * the frames that failed to load. */
export function shownAt(layer: Dated, clockDay: string, clockMs: number, nowMs: number, missing?: ReadonlySet<number>): Shown {
  const t = layer.tiles;
  if (t.temporal !== "subdaily") return dayShown(layer, clockDay, new Date(nowMs));
  const rule = { stepMinutes: t.step_minutes ?? 0, lagMinutes: t.lag_minutes ?? 0, maxAgeMinutes: t.max_age_minutes ?? 0 };
  const ms = frameAt(rule, clockMs, nowMs, missing);
  const published = nowMs - rule.lagMinutes * MINUTE_MS;
  const step = rule.stepMinutes * MINUTE_MS;
  const newest = step > 0 ? Math.floor(Math.min(clockMs, published) / step) * step : null;
  return {
    day: ms === null ? "" : frameToken(ms),
    latest: ms !== null && clockMs > published,
    frame: { ms, atMs: clockMs, skipped: ms !== null && newest !== null && newest !== ms ? newest : null },
  };
}

export function tileUrlFor(layer: Dated, day: string): string | null {
  return layer.tiles.url ? layer.tiles.url.replaceAll("{date}", day).replaceAll("{time}", day) : null;
}

/** "11 Nov 2026 · latest published", or just the day when it is the clock's. */
export function dayWords(shown: Shown): string {
  const date = formatDate(new Date(`${shown.day}T00:00:00Z`));
  return shown.latest ? `${date} · latest published` : date;
}

/** A frame against the clock ("Frame of 12:00 UTC, 7 min before the clock"), or a day as ``dayWords`` says it.
 * ``clockMs`` is the clock now, if it has moved on since the frame was chosen. */
export function shownWords(shown: Shown, clockMs?: number): string {
  const f = shown.frame;
  if (!f) return dayWords(shown);
  if (f.ms === null) return "No frame recent enough for the clock's time";
  return `${frameWords(f.ms, Math.max(f.ms, clockMs ?? f.atMs), f.skipped)}${shown.latest ? " · latest published" : ""}`;
}

/** A day or a frame being loaded, by its url token: "5 Nov 2026", or "the 13:10 UTC frame". */
export function tokenWords(token: string): string {
  return token.includes("T") ? `the ${formatTime(new Date(token))} UTC frame` : formatDate(new Date(`${token}T00:00:00Z`));
}

/** "12:00 UTC, 22 Nov 2026" for a frame, "5 Nov 2026" for a day. */
export function shownDate(shown: Shown): string {
  const ms = shown.frame?.ms;
  if (ms === undefined || ms === null) return formatDate(new Date(`${shown.day}T00:00:00Z`));
  return `${formatTime(new Date(ms))} UTC, ${formatDate(new Date(ms))}`;
}
