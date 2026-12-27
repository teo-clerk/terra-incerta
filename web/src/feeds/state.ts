// A feed's state and its age in words, said wherever its records are drawn: live, stale (past two of its refreshes),
// partial (some parts kept from an older fetch) or unavailable (no file), and "as of 14:15 UTC, 32 minutes ago".

import { formatDate, formatTime } from "../lib/format";

export type FeedState = "live" | "partial" | "stale" | "unavailable";

export interface FeedCadence {
  /** How often the job refreshes the feed, ms. */
  everyMs: number;
}

/** A feed's file reduced to what its state needs. */
export interface FeedTimes {
  trueAt: Date;
  partial: readonly string[];
}

/** One late refresh is ordinary (schedules run late, files are cached); past two the feed is stale. */
const REFRESHES_BEFORE_STALE = 2;

export function feedState(times: FeedTimes | null, now: Date, cadence: FeedCadence): FeedState {
  if (!times) return "unavailable";
  if (now.getTime() - times.trueAt.getTime() > REFRESHES_BEFORE_STALE * cadence.everyMs) return "stale";
  return times.partial.length > 0 ? "partial" : "live";
}

const MINUTE_MS = 60_000;

/** "32 minutes ago". A time ahead of now (a skewed clock) is "just now", never a time to come. */
export function agoWords(at: Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - at.getTime()) / MINUTE_MS);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  return `${Math.floor(hours / 24)} days ago`;
}

export const isSameDay = (a: Date, b: Date): boolean => a.toISOString().slice(0, 10) === b.toISOString().slice(0, 10);

/** "as of 14:15 UTC, 32 minutes ago", with the day once it is not today's (UTC). */
export function ageSentence(trueAt: Date, now: Date): string {
  const when = isSameDay(trueAt, now) ? `${formatTime(trueAt)} UTC` : `${formatDate(trueAt)}, ${formatTime(trueAt)} UTC`;
  return `as of ${when}, ${agoWords(trueAt, now)}`;
}
