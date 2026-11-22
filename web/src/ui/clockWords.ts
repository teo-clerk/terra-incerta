// The clock's words: where the clock stands against the real time (in the pill and in its popover), and the sentence
// for a moment the orbit data cannot reach. The page keeps one clock, in UTC.

import { formatCountdown, formatTime } from "../lib/format";

/** Within this of the real time the clock counts as live. */
export const LIVE_WITHIN_MS = 120_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const isoDay = (d: Date): string => d.toISOString().slice(0, 10);

/** "Live", "2 h 14 min from now" or "3 d 2 h ago": the popover's full account. */
export function relation(at: Date, now: Date): { live: boolean; text: string } {
  const d = at.getTime() - now.getTime();
  if (Math.abs(d) < LIVE_WITHIN_MS) return { live: true, text: "Live" };
  return { live: false, text: d > 0 ? `${formatCountdown(now, at)} from now` : `${formatCountdown(at, now)} ago` };
}

/** A span in its largest whole unit: "5 min", "2 h", "3 d". */
export function shortSpan(ms: number): string {
  const span = Math.abs(ms);
  if (span < HOUR_MS) return `${Math.floor(span / 60_000)} min`;
  if (span < 2 * DAY_MS) return `${Math.floor(span / HOUR_MS)} h`;
  return `${Math.floor(span / DAY_MS)} d`;
}

/** "19 Nov", with the year only when it is not this year's. */
export function shortDate(d: Date, now: Date): string {
  const day = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return d.getUTCFullYear() === now.getUTCFullYear() ? day : `${day} ${d.getUTCFullYear()}`;
}

export interface PillWords {
  live: boolean;
  /** "14:02 UTC". */
  time: string;
  /** The clock's day, once it is not today's. */
  date: string | null;
  /** "Live", "in 2 h" or "3 d ago". */
  rel: string;
}

/** What the pill says: the time, then the day once it is another day, then how far the clock is from now. */
export function pillWords(at: Date, now: Date): PillWords {
  const d = at.getTime() - now.getTime();
  const live = Math.abs(d) < LIVE_WITHIN_MS;
  return {
    live,
    time: `${formatTime(at)} UTC`,
    date: isoDay(at) === isoDay(now) ? null : shortDate(at, now),
    rel: live ? "Live" : d > 0 ? `in ${shortSpan(d)}` : `${shortSpan(d)} ago`,
  };
}

/** The sentence under the scrubber when the clock is past the orbit data's reach either way; null inside it. */
export function outOfRange(at: Date, withdrawAt: Date | null, withdrawBefore: Date | null): string | null {
  if (withdrawAt && at.getTime() > withdrawAt.getTime()) {
    return `From ${shortDate(withdrawAt, at)} the orbit data is too old to say where every satellite images, so some strips are not drawn.`;
  }
  if (withdrawBefore && at.getTime() < withdrawBefore.getTime()) {
    return `Before ${shortDate(withdrawBefore, at)} is too long before the orbit data was issued to say where every satellite imaged, so some strips are not drawn.`;
  }
  return null;
}
