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

function agoWords(ms: number): string {
  const minutes = Math.floor(ms / MINUTE_MS);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  return `${Math.floor(hours / 24)} days ago`;
}

/** "as of 14:15 UTC, 32 minutes ago", with the day once it is not today's (UTC). A time ahead of now (a skewed
 * clock) is "just now", never a time to come. */
export function ageSentence(trueAt: Date, now: Date): string {
  const sameDay = trueAt.toISOString().slice(0, 10) === now.toISOString().slice(0, 10);
  const when = sameDay ? `${formatTime(trueAt)} UTC` : `${formatDate(trueAt)}, ${formatTime(trueAt)} UTC`;
  return `as of ${when}, ${agoWords(Math.max(0, now.getTime() - trueAt.getTime()))}`;
}
