// Asking Digitraffic for ships while their switch is on (fusion phase 7, stage 1): once at once, then once a minute for
// what was reported since its own last update (its time, not the visitor's clock, which may be off), only while the tab
// is shown. A throttled answer (429) is waited out as long as it asks; failures back off, doubling. Ships already in
// are kept through failures, and said to be stale once two polls have passed without news.

import { KEEP_SILENT_MS, mergeReports, parseLocations, type Fleet } from "./ais";

export const LOCATIONS_URL = "https://meri.digitraffic.fi/api/ais/v1/locations";
export const POLL_MS = 60_000;
/** Each request reaches back this far before the last update, for reports that arrived late; repeats are ignored. */
export const OVERLAP_MS = 60_000;
export const MAX_BACKOFF_MS = 15 * 60_000;
/** Past this many polls without a good answer, the ships shown are stale. */
const POLLS_BEFORE_STALE = 2;

export type Outcome = { kind: "ok" } | { kind: "throttled"; retryAfterMs: number | null } | { kind: "failed" };

export interface ShipFeedView {
  state: "loading" | "live" | "stale" | "failed";
  fleet: Fleet;
  /** Digitraffic's last update of what it served, as of the last good answer. */
  updatedMs: number | null;
  /** Records the last answer had that could not be read. */
  skipped: number;
  /** How far the visitor's clock is behind Digitraffic's (ms, never below 0): its data was updated this long after the
   * time the visitor's clock gave when the answer came. Ages are read on Digitraffic's time, the visitor's clock plus
   * this. A clock ahead is not set back: a feed that has stopped updating would then look fresh. */
  skewMs: number;
  /** The last request was refused for asking too often. */
  throttled: boolean;
  /** Why the last request failed, in words. */
  message: string | null;
}

export interface FeedDeps {
  fetchJson: (url: string, signal: AbortSignal) => Promise<{ status: number; retryAfter: string | null; json: unknown }>;
  /** Runs `fn` after `ms`; returns what cancels it. */
  schedule: (fn: () => void, ms: number) => () => void;
  now: () => number;
  visible: () => boolean;
  /** Calls back when the tab is shown or hidden; returns what unsubscribes. */
  onVisibility: (cb: () => void) => () => void;
  onView: (view: ShipFeedView) => void;
}

export const locationsUrl = (sinceMs: number | null): string => (sinceMs === null ? LOCATIONS_URL : `${LOCATIONS_URL}?from=${sinceMs - OVERLAP_MS}`);

/** How long to wait before the next request, after `failures` failures in a row (this one included). */
export function delayAfter(outcome: Outcome, failures: number): number {
  if (outcome.kind === "ok") return POLL_MS;
  const backoff = Math.min(MAX_BACKOFF_MS, POLL_MS * 2 ** Math.min(failures, 20));
  if (outcome.kind === "throttled" && outcome.retryAfterMs !== null) return Math.min(MAX_BACKOFF_MS, Math.max(backoff, outcome.retryAfterMs));
  return backoff;
}

/** A Retry-After header in seconds or as an HTTP date, as a wait from `nowMs`; null if it says neither. */
export function retryAfterMs(header: string | null, nowMs: number): number | null {
  if (header === null) return null;
  if (/^\d+$/.test(header.trim())) return Number(header.trim()) * 1000;
  const at = Date.parse(header);
  return Number.isFinite(at) ? Math.max(0, at - nowMs) : null;
}

/** Starts asking; returns what stops it (no request is made, and no answer is used, after). */
export function startShipFeed(deps: FeedDeps): () => void {
  let view: ShipFeedView = { state: "loading", fleet: new Map(), updatedMs: null, skipped: 0, skewMs: 0, throttled: false, message: null };
  let lastGoodMs: number | null = null;
  let failures = 0;
  let due = true;
  let stopped = false;
  let inFlight: AbortController | null = null;
  let cancelTimer: () => void = () => undefined;
  const emit = (next: Partial<ShipFeedView>) => { view = { ...view, ...next }; deps.onView(view); };

  const wait = (ms: number) => {
    due = false;
    cancelTimer = deps.schedule(() => { due = true; if (deps.visible()) void poll(); }, ms);
  };
  const failed = (outcome: Outcome, message: string) => {
    failures += 1;
    const stale = lastGoodMs !== null && deps.now() - lastGoodMs > POLLS_BEFORE_STALE * POLL_MS;
    emit({ state: lastGoodMs === null ? "failed" : stale ? "stale" : "live", throttled: outcome.kind === "throttled", message });
    wait(delayAfter(outcome, failures));
  };

  async function poll() {
    if (stopped || inFlight) return;
    due = false;
    const abort = new AbortController();
    inFlight = abort;
    // After a long absence every ship has fallen silent: ask for all of them, not hours of changes.
    const since = lastGoodMs !== null && deps.now() - lastGoodMs <= KEEP_SILENT_MS ? view.updatedMs : null;
    try {
      const answer = await deps.fetchJson(locationsUrl(since), abort.signal);
      if (stopped) return;
      if (answer.status === 429) return failed({ kind: "throttled", retryAfterMs: retryAfterMs(answer.retryAfter, deps.now()) }, "Digitraffic asked to be asked less often");
      if (answer.status !== 200) return failed({ kind: "failed" }, `Digitraffic answered ${answer.status}`);
      const read = parseLocations(answer.json);
      failures = 0;
      lastGoodMs = deps.now();
      const skewMs = Math.max(0, read.updatedMs - deps.now());
      emit({
        state: "live", fleet: mergeReports(view.fleet, read.reports, deps.now() + skewMs), updatedMs: read.updatedMs, skipped: read.skipped,
        skewMs, throttled: false, message: null,
      });
      wait(POLL_MS);
    } catch (error: unknown) {
      if (stopped) return;
      failed({ kind: "failed" }, error instanceof Error ? error.message : "the request failed");
    } finally {
      if (inFlight === abort) inFlight = null;
    }
  }

  const unsubscribe = deps.onVisibility(() => { if (due && deps.visible()) void poll(); });
  deps.onView(view);
  if (deps.visible()) void poll();
  return () => {
    stopped = true;
    inFlight?.abort();
    cancelTimer();
    unsubscribe();
  };
}
