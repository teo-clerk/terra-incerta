// Which day a daily layer shows. The clock drives it: drag the clock's scrubber back a week and every daily layer shows
// that week's clouds, fires and seas, up to the newest day each one has published. A layer is never shown as newer
// than it is: when the clock is ahead of a layer, the layer holds at its latest day and says so.

import { formatDate } from "../lib/format";

const DAY_MS = 86_400_000;

type Dated = { data_date: string | null; tiles: { url: string | null; temporal: "static" | "daily"; lag_days: number } };

export type Shown = { day: string; latest: boolean };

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

export function tileUrlFor(layer: Dated, day: string): string | null {
  return layer.tiles.url ? layer.tiles.url.replaceAll("{date}", day) : null;
}

/** "11 Nov 2026 · latest published", or just the day when it is the clock's. */
export function dayWords(shown: Shown): string {
  const date = formatDate(new Date(`${shown.day}T00:00:00Z`));
  return shown.latest ? `${date} · latest published` : date;
}
