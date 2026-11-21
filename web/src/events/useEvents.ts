// The three event feeds, fetched once per visit and kept for the session. Each feed stands alone: one that fails
// is said in the Events drawer while the others still draw, so a dead feed is never a blank globe.

import { useCallback, useEffect, useMemo, useState } from "react";
import { EONET_ERUPTIONS_URL, EONET_RECENT_URL, parseEonet } from "./eonet";
import type { EarthEvent } from "./types";
import { parseUsgs, USGS_URL } from "./usgs";

export type FeedId = "recent" | "eruptions" | "quakes";

export type FeedState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; count: number; updated: number | null };

type Parsed = { events: EarthEvent[]; updated: number | null };

const FEEDS: Record<FeedId, { url: string; parse: (body: unknown) => Parsed }> = {
  recent: { url: EONET_RECENT_URL, parse: (b) => ({ events: parseEonet(b), updated: null }) },
  eruptions: { url: EONET_ERUPTIONS_URL, parse: (b) => ({ events: parseEonet(b), updated: null }) },
  quakes: { url: USGS_URL, parse: (b) => { const q = parseUsgs(b); return { events: q.events, updated: q.generated }; } },
};
const FEED_IDS = Object.keys(FEEDS) as FeedId[];
const TIMEOUT_MS = 20_000;
/** The feeds the page asks for are about 100 kB each; a body far larger is not one of them. */
const MAX_BODY_CHARS = 5_000_000;

/** One request per feed per visit; a failed one is forgotten so "Try again" asks again. */
const session = new Map<FeedId, Promise<Parsed>>();

function load(id: FeedId): Promise<Parsed> {
  const known = session.get(id);
  if (known) return known;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
  const made = fetch(FEEDS[id].url, { credentials: "omit", referrerPolicy: "no-referrer", signal: controller.signal })
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); })
    .then((text) => { if (text.length > MAX_BODY_CHARS) throw new Error("answer too large"); return JSON.parse(text) as unknown; })
    .then(FEEDS[id].parse)
    .catch((e: unknown) => {
      session.delete(id);
      throw new Error(controller.signal.aborted ? "no answer in 20 s" : e instanceof Error ? e.message : String(e));
    })
    .finally(() => window.clearTimeout(timer));
  session.set(id, made);
  return made;
}

export interface EventsState {
  events: EarthEvent[];
  feeds: Record<FeedId, FeedState>;
  /** Asks the failed feeds again. */
  retry: () => void;
}

const LOADING: Record<FeedId, FeedState> = { recent: { status: "loading" }, eruptions: { status: "loading" }, quakes: { status: "loading" } };

export function useEvents(): EventsState {
  const [byFeed, setByFeed] = useState<Partial<Record<FeedId, EarthEvent[]>>>({});
  const [feeds, setFeeds] = useState<Record<FeedId, FeedState>>(LOADING);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    for (const id of FEED_IDS) {
      load(id).then(
        (p) => {
          if (!live) return;
          // Asking again returns the same cached list for a feed that had loaded: nothing changes then.
          setByFeed((prev) => (prev[id] === p.events ? prev : { ...prev, [id]: p.events }));
          setFeeds((prev) => ({ ...prev, [id]: { status: "ready", count: p.events.length, updated: p.updated } }));
        },
        (e: unknown) => {
          if (live) setFeeds((prev) => ({ ...prev, [id]: { status: "error", message: e instanceof Error ? e.message : String(e) } }));
        },
      );
    }
    return () => { live = false; };
  }, [attempt]);

  const retry = useCallback(() => {
    setFeeds((prev) => Object.fromEntries(FEED_IDS.map((id) => [id, prev[id].status === "error" ? { status: "loading" } : prev[id]])) as Record<FeedId, FeedState>);
    setAttempt((n) => n + 1);
  }, []);
  // One event per id, even if a feed lists one twice.
  const events = useMemo(() => [...new Map(FEED_IDS.flatMap((id) => byFeed[id] ?? []).map((e) => [e.id, e])).values()], [byFeed]);
  return { events, feeds, retry };
}
