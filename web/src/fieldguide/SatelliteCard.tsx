// A satellite's card: what it is in two sentences, what it is good for, where it is and how fast it goes right now,
// when it next images the chosen place, and one tap deeper the instrument and the physics (How it works) and the
// orbit data's age and error (How sure).

import { ageText, formatDate, formatTime, daysBetween } from "../lib/format";
import { predictedErrorKm } from "../lib/maths";
import type { ErrorModel, SatelliteRecord } from "../lib/types";
import { describePoint, type PlaceIndex } from "../place/search";
import { bandReachKm } from "../satellites/band";
import type { Tracked } from "../satellites/orbit";
import { Card, Deeper } from "../ui/Card";
import { Icon } from "../ui/Icon";
import type { Departure } from "./departures";
import { localSolarTime, orbitFacts, SUN_RATE_DEG_PER_DAY, type OrbitFacts } from "./facts";
import { missionFor } from "./missions";
import { NextPasses } from "./NextPasses";
import { SATELLITE_WORD_TEXT, satelliteStatus } from "./status";

type Props = {
  t: Tracked | null;
  record: SatelliteRecord;
  now: Date;
  errorModel: ErrorModel | null;
  rows: Departure[];
  issued: Date | null;
  placeName: string;
  places: PlaceIndex | null;
  riding: boolean;
  seeing: boolean;
  onRide: (on: boolean) => void;
  /** While riding, "See the newest picture here": the ground beneath, in the point card (null when not offered). */
  onBeneath: (() => void) | null;
  /** "Ride one orbit": its story (stories/satelliteStory.ts); null for a satellite with no strip, or not drawn now. */
  onOrbit: (() => void) | null;
  onSee: (layerIds: string[], on: boolean) => void;
  onBack: (() => void) | null;
  onClose: () => void;
};

const MIN_PER_DAY = 1_440;

function Readout({ f, now, places }: { f: OrbitFacts; now: Date; places: PlaceIndex | null }) {
  const below = describePoint(places, f.lat, f.lon);
  return (
    <dl className="readout live">
      <div><dt>Height</dt><dd>{Math.round(f.altitudeKm).toLocaleString("en-GB")} km</dd></div>
      <div><dt>Speed</dt><dd>{f.speedKmS.toFixed(2)} km/s</dd></div>
      <div><dt>One orbit</dt><dd>{f.periodMin.toFixed(1)} min</dd></div>
      <div><dt>Sundial below it</dt><dd>{localSolarTime(f.lon, now)}</dd></div>
      <div className="readout-wide"><dt>Below it now</dt><dd>{below.title}{below.sub ? <span className="readout-sub"> · {below.sub}</span> : null}</dd></div>
    </dl>
  );
}

function orbitSentence(f: OrbitFacts): string {
  const perDay = (MIN_PER_DAY / f.periodMin).toFixed(1);
  const turn = `${f.precessionDegPerDay >= 0 ? "" : "−"}${Math.abs(f.precessionDegPerDay).toFixed(2)}°`;
  const base = `Tilted ${f.inclinationDeg.toFixed(1)}° to the equator, it circles the Earth ${perDay} times a day. The Earth's bulge turns the plane of its orbit ${turn} a day.`;
  return f.sunSynchronous
    ? `${base} That is once a year, in step with the Sun (${SUN_RATE_DEG_PER_DAY.toFixed(3)}° a day): the orbit is sun-synchronous, so it passes over each latitude at the same local time every day, and its pictures are lit alike.`
    : `${base} That is not in step with the Sun, so it passes at a different local time from one day to the next.`;
}

function HowSure({ t, record, now, errorModel }: { t: Tracked | null; record: SatelliteRecord; now: Date; errorModel: ErrorModel | null }) {
  if (!t) return <p>No orbital elements came back for it from CelesTrak in this update, so nothing about its position is shown.</p>;
  const age = daysBetween(t.epoch, now);
  const errorKm = errorModel ? predictedErrorKm(errorModel, Math.abs(age)) : null;
  return (
    <>
      <p>
        Its position is propagated in your browser with SGP4 from orbit data issued {formatDate(t.epoch)} {formatTime(t.epoch)} UTC,
        {" "}{ageText(age)} {age >= 0 ? "before" : "after"} the time shown.
        {errorKm !== null && <> At that age the measured error model puts it within about {errorKm < 1 ? "1" : errorKm.toFixed(0)} km of where it is drawn: {errorKm <= bandReachKm(t.satrec)
          ? "the pale band along its path on the globe reaches that far ahead of it and behind it."
          : "farther than the pale band along its path on the globe, which stops a quarter of an orbit ahead of it and behind it."}</>}
      </p>
      <p>
        Past {record.age_limit_days.toFixed(1)} days from that epoch the error would exceed a tenth of its swath, and it is taken off the
        globe rather than drawn in the wrong place ({record.age_limit_set_by}).
      </p>
      {!record.swath.verified && <p>Its swath width ({record.swath.width_km?.toLocaleString("en-GB")} km) is not yet confirmed against the mission handbook.</p>}
      <p className="faint">Orbital elements: CelesTrak GP data, fetched by a scheduled job; no visitor's browser asks CelesTrak.</p>
    </>
  );
}

export function SatelliteCard({ t, record, now, errorModel, rows, issued, placeName, places, riding, seeing, onRide, onBeneath, onOrbit, onSee, onBack, onClose }: Props) {
  const mission = missionFor(record);
  const status = satelliteStatus(t, record, now);
  const facts = t ? orbitFacts(t, now) : null;
  const flying = status.word !== "WITHDRAWN" && status.word !== "NO DATA";
  return (
    <Card cardKey={`sat-${record.norad}`} kicker={mission?.kicker ?? record.mission} title={record.name} onBack={onBack} onClose={onClose}
      sub={<><span className={`status-word tone-${status.tone}`}>{SATELLITE_WORD_TEXT[status.word]}</span> {status.sentence}</>}>
      {mission && <p className="card-plain">{mission.plain}</p>}
      {mission && <p className="good-for"><span className="good-for-label">Good for</span> {mission.goodFor.join(" · ")}</p>}
      <div className="card-actions">
        {flying && (
          <button type="button" className={riding ? "tile-button" : "sign-button small"} aria-pressed={riding} onClick={() => onRide(!riding)}>
            <Icon name="follow" size={18} /><span>Ride along</span>
          </button>
        )}
        {flying && onOrbit && (
          <button type="button" className="tile-button" onClick={onOrbit}>
            <Icon name="satellite" size={18} /><span>Ride one orbit</span>
          </button>
        )}
        {riding && onBeneath && (
          <button type="button" className="tile-button" onClick={onBeneath}>
            <Icon name="eye" size={18} /> See the newest picture here
          </button>
        )}
        {mission && mission.seesLayers.length > 0 && (
          <button type="button" className="tile-button" aria-pressed={seeing} onClick={() => onSee(mission.seesLayers, !seeing)}>
            <Icon name="eye" size={18} /> See what it made
          </button>
        )}
      </div>
      {facts && flying && <Readout f={facts} now={now} places={places} />}
      {record.swath.kind !== "track" && (
        <NextPasses rows={rows} now={now} issued={issued} label={`Next time ${record.name} images ${placeName}`} />
      )}
      <Deeper title="How it works">
        {mission && <p><strong>{mission.instrument}</strong></p>}
        {mission?.howItWorks.map((para) => <p key={para.slice(0, 32)}>{para}</p>)}
        {facts && <p>{orbitSentence(facts)}</p>}
      </Deeper>
      <Deeper title="How sure">
        <HowSure t={t} record={record} now={now} errorModel={errorModel} />
        {mission?.links.map((l) => <p key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a></p>)}
      </Deeper>
    </Card>
  );
}
