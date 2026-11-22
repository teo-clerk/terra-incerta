// A live event's card: what is happening in two plain sentences, a button that shows it from orbit, which
// satellites pass over it next, and one tap deeper who reported it and how far the numbers can be trusted.

import { useId, type ReactNode } from "react";
import type { Departure } from "../fieldguide/departures";
import { NextPasses } from "../fieldguide/NextPasses";
import { formatDate, formatTime } from "../lib/format";
import { Card, Deeper } from "../ui/Card";
import { Icon } from "../ui/Icon";
import { agoText, kindWord, plainWords } from "./describe";
import { appearsBy, latestReport } from "./track";
import type { EarthEvent } from "./types";

type Props = {
  event: EarthEvent;
  now: Date;
  rows: Departure[];
  issued: Date | null;
  /** What "See it from orbit" will do, said before it is pressed. */
  seeText: string;
  onSee: () => void;
  /** The 10 m picture section for this kind of event, with its own heading. */
  picture: ReactNode;
  /** What the phase 4 families add (a mapped perimeter, detections, a forecast), each with its own heading. */
  evidence?: ReactNode;
  onSatellite: (norad: number) => void;
  onBack: (() => void) | null;
  onClose: () => void;
};

/** What each kind's numbers are, and how far to trust them. */
const CAVEAT: Record<EarthEvent["kind"], string> = {
  storm: "Winds are the warning centre's estimate of the strongest sustained wind, not a measurement at one place. Between reports (every six hours) the position is drawn as a straight line.",
  fire: "The area is the incident's reported size, which grows and is revised. A planned burn is listed with the wildfires because it burns the same way.",
  ice: "Positions come from weekly ice charts made from satellite images, so the drift between two reports is drawn as a straight line.",
  volcano: "The list is updated weekly. \"Erupting since\" is when the current eruption began; it does not say how active the volcano is today.",
  quake: "USGS revises location, depth and magnitude in the first hours as more stations report. Magnitudes of different types (mww, mb) are close but not identical.",
};

const coords = (lat: number, lon: number) =>
  `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? "E" : "W"}`;

function HowSure({ event }: { event: EarthEvent }) {
  const first = new Date(event.reports[0].at), last = new Date(latestReport(event).at);
  const where = latestReport(event);
  return (
    <>
      <dl className="meta">
        <dt>Reported by</dt>
        <dd>
          {event.sources.length === 0 ? "No source link came with it." : event.sources.map((s, i) => (
            <span key={s.url}>{i > 0 && ", "}<a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a></span>
          ))}
        </dd>
        <dt>Feed</dt><dd>{event.feed === "USGS" ? "USGS earthquake feed" : "NASA EONET"}, read by your browser when the page loaded</dd>
        <dt>Reports</dt>
        <dd>{event.reports.length === 1 ? `One, ${formatDate(first)} ${formatTime(first)} UTC` : `${event.reports.length}, ${formatDate(first)} to ${formatDate(last)}`}</dd>
        <dt>Last position</dt><dd>{coords(where.lat, where.lon)}</dd>
        {event.depthKm !== null && <><dt>Depth</dt><dd>{event.depthKm.toFixed(1)} km</dd></>}
      </dl>
      <p>{CAVEAT[event.kind]}</p>
    </>
  );
}

export function EventCard({ event, now, rows, issued, seeText, onSee, picture, evidence, onSatellite, onBack, onClose }: Props) {
  const [first, second] = plainWords(event);
  const seeId = useId();
  const last = latestReport(event);
  const notYet = !appearsBy(event, now.getTime());
  const feed = event.feed === "USGS" ? "USGS" : "NASA EONET";
  // A fire's card leads with its best evidence: the same ground at 10 m before and after (still behind its own press).
  const picturesFirst = event.kind === "fire";
  const sub = event.kind === "volcano" ? `Erupting since ${formatDate(new Date(event.reports[0].at))}`
    : event.kind === "quake" ? `Struck ${agoText(last.at, Date.now())}` : `Last reported ${agoText(last.at, Date.now())}`;
  return (
    <Card cardKey={`evt-${event.id}`} kicker={`${kindWord(event)} · ${feed}`} title={event.title} sub={sub} onBack={onBack} onClose={onClose}>
      <p className="card-plain">{first}</p>
      {picturesFirst && picture}
      {picturesFirst && evidence}
      {notYet && (
        <p className="sheet-small">
          The clock is set before its first report ({formatDate(new Date(event.reports[0].at))}), so it is not on the globe yet.
        </p>
      )}
      <div className="card-actions">
        <button type="button" className="sign-button small" aria-describedby={seeId} onClick={onSee}>
          <Icon name={event.kind === "quake" ? "arrow" : "eye"} size={18} /><span>{event.kind === "quake" ? "Fly there" : "See it from orbit"}</span>
        </button>
      </div>
      <p id={seeId} className="sheet-small">{seeText}</p>
      {!picturesFirst && picture}
      {!picturesFirst && evidence}
      <NextPasses rows={rows} now={now} issued={issued} onSatellite={onSatellite} label="Next satellites over it" />
      {/* What can be seen of it from orbit: one tap deeper, so the card leads with what happened and what to do. */}
      <Deeper title="How it works"><p>{second}</p></Deeper>
      <Deeper title="How sure">
        <HowSure event={event} />
      </Deeper>
    </Card>
  );
}
