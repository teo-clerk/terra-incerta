// The Events drawer: every live event by kind, each kind switchable on the globe, and every feed's state said
// plainly (loading, how many, or why it failed). The keyboard path to every event pin.

import { memo, useMemo } from "react";
import { formatDate, formatTime } from "../lib/format";
import { agoText } from "./describe";
import { EVENT_INK } from "../globe/ink";
import { RECENT_DAYS } from "./eonet";
import { appearsBy, latestReport } from "./track";
import { EVENT_KINDS, type EarthEvent, type EventKind } from "./types";
import type { FeedId, FeedState } from "./useEvents";
import { USGS_MIN_MAGNITUDE, USGS_WINDOW_DAYS } from "./usgs";

type Props = {
  events: EarthEvent[];
  feeds: Record<FeedId, FeedState>;
  kinds: Record<EventKind, boolean>;
  at: Date;
  selected: string | null;
  onKind: (kind: EventKind, on: boolean) => void;
  onSelect: (event: EarthEvent) => void;
  onRetry: () => void;
};

/** Groups this long start folded, so the short ones above them stay in view. */
const OPEN_UP_TO = 10;

const GROUPS: Record<EventKind, { title: string; feed: FeedId; note: string }> = {
  storm: { title: "Storms", feed: "recent", note: "Tropical storms and their tracks, from the warning centres. Drag the clock to watch one move." },
  volcano: { title: "Eruptions", feed: "eruptions", note: "Volcanoes the Smithsonian Global Volcanism Program lists as erupting, from its weekly report." },
  ice: { title: "Icebergs", feed: "recent", note: "Large icebergs followed on the ice charts, with the track of their drift." },
  fire: {
    title: "Fires", feed: "recent",
    note: `Fires reported to EONET in the last ${RECENT_DAYS} days, mostly from US incident reports. For fires seen from orbit everywhere, switch on the Active fires layer.`,
  },
  quake: {
    title: "Earthquakes", feed: "quakes",
    note: `Every earthquake of magnitude ${USGS_MIN_MAGNITUDE} or more in the past ${USGS_WINDOW_DAYS} days. Play the clock from a week ago to watch them arrive.`,
  },
};

const FEED_NAME: Record<FeedId, string> = { recent: "NASA EONET (storms, fires, ice)", eruptions: "NASA EONET (eruptions)", quakes: "USGS earthquakes" };

function order(kind: EventKind): (a: EarthEvent, b: EarthEvent) => number {
  if (kind === "quake") return (a, b) => (b.reports[0].magnitude?.value ?? 0) - (a.reports[0].magnitude?.value ?? 0);
  return (a, b) => latestReport(b).at - latestReport(a).at;
}

/** A row changes only when its event, its selection or its "later" state does, not on every tick of the clock. */
const Row = memo(function Row({ event, later, selected, onSelect }: { event: EarthEvent; later: boolean; selected: boolean; onSelect: (e: EarthEvent) => void }) {
  const when = event.kind === "volcano" ? `since ${formatDate(new Date(event.reports[0].at))}` : agoText(latestReport(event).at, Date.now());
  return (
    <li>
      <button type="button" className={selected ? "sat-row selected" : "sat-row"} aria-current={selected || undefined} onClick={() => onSelect(event)}>
        <span className={`event-glyph glyph-${event.kind}`} style={{ color: EVENT_INK[event.kind] }} aria-hidden="true" />
        <span className="sat-name">{event.title}</span>
        <span className="sat-kind">{when}</span>
        {later && <span className="sat-status tone-muted" title="The clock is set before its first report">Later</span>}
      </button>
    </li>
  );
});

function FeedLine({ id, state, onRetry }: { id: FeedId; state: FeedState; onRetry: () => void }) {
  if (state.status === "loading") return <li>Loading {FEED_NAME[id]}…</li>;
  if (state.status === "error") {
    return (
      <li className="error-text">
        <span role="alert">{FEED_NAME[id]} did not load ({state.message}); the other events still show.</span>{" "}
        <button type="button" className="link-button" onClick={onRetry}>Try again</button>
      </li>
    );
  }
  const updated = state.updated ? `, list made ${formatDate(new Date(state.updated))} ${formatTime(new Date(state.updated))} UTC` : "";
  return <li>{FEED_NAME[id]}: {state.count} {state.count === 1 ? "event" : "events"}{updated}</li>;
}

export function EventList({ events, feeds, kinds, at, selected, onKind, onSelect, onRetry }: Props) {
  const groups = useMemo(() => Object.fromEntries(EVENT_KINDS.map((k) => [k, events.filter((e) => e.kind === k).sort(order(k))])) as Record<EventKind, EarthEvent[]>, [events]);
  const ms = at.getTime();
  return (
    <>
      <p className="drawer-note">
        Reported by agencies and read by your browser from NASA EONET and USGS when the page opened. Each appears on the
        globe once the clock reaches its first report.
      </p>
      <ul className="feed-lines" aria-label="Feeds">
        {(Object.keys(feeds) as FeedId[]).map((id) => <FeedLine key={id} id={id} state={feeds[id]} onRetry={onRetry} />)}
      </ul>
      {EVENT_KINDS.map((kind) => {
        const group = GROUPS[kind];
        const rows = groups[kind];
        const headId = `events-${kind}`;
        return (
          <section key={kind} aria-labelledby={headId}>
            <div className="event-group-head">
              <span className={`event-glyph glyph-${kind}`} style={{ color: EVENT_INK[kind] }} aria-hidden="true" />
              <h3 id={headId} className="drawer-h">{group.title} <span className="event-count">{rows.length}</span></h3>
              <input type="checkbox" className="switch" checked={kinds[kind]} aria-label={`Show ${group.title.toLowerCase()} on the globe`}
                onChange={(e) => onKind(kind, e.target.checked)} />
            </div>
            <p className="drawer-note">{group.note}</p>
            {rows.length === 0 && feeds[group.feed].status === "ready" && <p className="drawer-note">None in this window.</p>}
            {rows.length > 0 && (
              <details className="event-rows" open={rows.length <= OPEN_UP_TO}>
                <summary>List all {rows.length}</summary>
                <ul className="sat-list">
                  {rows.map((e) => <Row key={e.id} event={e} later={!appearsBy(e, ms)} selected={selected === e.id} onSelect={onSelect} />)}
                </ul>
              </details>
            )}
          </section>
        );
      })}
    </>
  );
}
