// When each satellite next images a place, one row each, with the reason it might not ("Orbit data 1.6 d old",
// "Near the swath edge"). A forecast is never written as an observation (R5): the line above the rows says which
// orbit data it was issued from.

import { formatCountdown, formatDate, formatDay, formatTime } from "../lib/format";
import { STATUS_TEXT, type Departure } from "./departures";

const GONE_AFTER_MS = 90_000;

type Props = {
  rows: Departure[];
  now: Date;
  issued: Date | null;
  /** Opens a satellite's card from its name; absent on the satellite's own card. */
  onSatellite?: (norad: number) => void;
  label: string;
};

function SatelliteName({ d, onSatellite }: { d: Departure; onSatellite?: (norad: number) => void }) {
  if (!onSatellite) return <span className="pass-name">{d.name}</span>;
  return <button type="button" className="pass-name link-button" onClick={() => onSatellite(Number(d.key))}>{d.name}</button>;
}

/** "in 2 h 14 min", or "now" while it is overhead. */
function untilWords(now: Date, at: Date): string {
  const until = formatCountdown(now, at);
  return until === "now" || until === "gone" ? until : `in ${until}`;
}

function TimedRow({ d, now, onSatellite }: { d: Departure; now: Date; onSatellite?: (norad: number) => void }) {
  const at = d.at!;
  return (
    <li className={`pass dep tone-${d.tone}`} title={d.why}>
      <span className="pass-head">
        <SatelliteName d={d} onSatellite={onSatellite} />
        <span className="pass-status">{STATUS_TEXT[d.status]}</span>
      </span>
      <span className="pass-when">
        <span className="pass-day">{formatDay(at, now)}</span> <span className="pass-time">{formatTime(at)} UTC</span>
        <span className="pass-until">{untilWords(now, at)}</span>
      </span>
      <span className="remark">{d.remark}</span>
      <span className="visually-hidden">. {d.why}</span>
    </li>
  );
}

export function NextPasses({ rows, now, issued, onSatellite, label }: Props) {
  const live = rows.filter((r) => !r.at || r.at.getTime() > now.getTime() - GONE_AFTER_MS);
  const timed = live.filter((r) => r.at);
  const untimed = live.filter((r) => !r.at);
  return (
    <section className="passes" aria-label={label}>
      <p className="passes-issued">
        <span className="badge badge-forecast">Forecast</span>
        {issued ? <span>from orbit data of {formatDate(issued)} {formatTime(issued)} UTC</span> : <span>no orbit data</span>}
      </p>
      {timed.length > 0 && (
        <ol className="pass-list">
          {timed.map((d) => <TimedRow key={d.key} d={d} now={now} onSatellite={onSatellite} />)}
        </ol>
      )}
      {untimed.length > 0 && (
        <ul className="pass-quiet">
          {untimed.map((d) => (
            <li key={d.key} className={`dep tone-${d.tone}`}>
              <SatelliteName d={d} onSatellite={onSatellite} />
              <span className="pass-status">{STATUS_TEXT[d.status]}</span>
              <span className="remark">{d.remark}</span>
              <span className="visually-hidden">. {d.why}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
