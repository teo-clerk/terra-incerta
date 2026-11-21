// The departures board, folded into a card: when each satellite next images a place, on split-flap tiles, with the
// reason it might not ("Orbit data 1.6 d old", "Near the swath edge"). A forecast is never written as an
// observation (R5): the strip says which orbit data it was issued from.

import { boardCountdown, boardDate, boardDay, boardTime } from "../lib/format";
import { FlapText } from "../ui/FlapText";
import type { Departure, Status } from "./departures";

const SHORT_STATUS: Partial<Record<Status, string>> = { "IMAGING NOW": "IMAGING", "NO PASS 72H": "NO PASS" };
const STATUS_CELLS = 9;
const ROW_STAGGER_MS = 45;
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
  const name = d.name;
  if (!onSatellite) return <span className="pass-name">{name}</span>;
  return <button type="button" className="pass-name link-button" onClick={() => onSatellite(Number(d.key))}>{name}</button>;
}

function TimedRow({ d, now, index, onSatellite }: { d: Departure; now: Date; index: number; onSatellite?: (norad: number) => void }) {
  const at = d.at!;
  const delay = index * ROW_STAGGER_MS;
  const time = boardTime(at);
  const until = boardCountdown(now, at);
  const status = SHORT_STATUS[d.status] ?? d.status;
  return (
    <li className={`pass dep tone-${d.tone}`} title={d.why}>
      <span className="pass-head">
        <SatelliteName d={d} onSatellite={onSatellite} />
        <span className="pass-day">{boardDay(at, now)}</span>
      </span>
      <span className="pass-flaps">
        <FlapText text={time} cells={5} label={`${time} UTC`} delay={delay} />
        <FlapText text={until} cells={6} label={`in ${until.toLowerCase()}`} delay={delay} />
        <FlapText text={status} cells={STATUS_CELLS} className="status" label={d.status} delay={delay} />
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
        {issued ? <span>from orbit data of {boardDate(issued)} {boardTime(issued)} UTC</span> : <span>no orbit data</span>}
      </p>
      {timed.length > 0 && (
        <ol className="pass-list">
          {timed.map((d, i) => <TimedRow key={d.key} d={d} now={now} index={i} onSatellite={onSatellite} />)}
        </ol>
      )}
      {untimed.length > 0 && (
        <ul className="pass-quiet">
          {untimed.map((d) => (
            <li key={d.key} className={`dep tone-${d.tone}`}>
              <SatelliteName d={d} onSatellite={onSatellite} />
              <FlapText text={SHORT_STATUS[d.status] ?? d.status} cells={STATUS_CELLS} className="status" label={d.status} />
              <span className="remark">{d.remark}</span>
              <span className="visually-hidden">. {d.why}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
