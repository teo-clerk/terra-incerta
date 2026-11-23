// A ship's card (fusion phase 7, stage 2): what it is and where it said it was going, as its crew broadcast it; how
// old its position is and how far it could have gone since (the ring on the globe); where the position came from;
// and "Follow it". Its name and type are asked of Digitraffic when the card opens, behind the same switch.

import { ageSentence } from "../feeds/state";
import { Card, Deeper } from "../ui/Card";
import { Icon } from "../ui/Icon";
import type { FixSource, Ship } from "./ais";
import type { ShipMark } from "./marks";
import { etaWords, navStatusWords, shipTypeWords, type Vessel } from "./vessel";

export type VesselLoad = { state: "loading" } | { state: "ready"; vessel: Vessel | null } | { state: "failed" };

type Props = {
  mmsi: number;
  /** Undefined until Digitraffic's first answer; null when it has had no report of it within the hour. */
  ship: Ship | null | undefined;
  /** Its mark at the clock's time; null when it is not drawn then. */
  mark: ShipMark | null;
  vessel: VesselLoad;
  following: boolean;
  /** Why the last follow ended by itself, if it did. */
  followEnded: "not-drawn" | "let-go" | null;
  onFollow: (on: boolean) => void;
  /** The time now on Digitraffic's clock. */
  now: Date;
  onBack: (() => void) | null;
  onClose: () => void;
};

const SOURCE: Record<FixSource, string | null> = {
  receiver: null,
  manual: "Its last position was typed in by hand, not read from a receiver: it may be far off.",
  "dead-reckoning": "Its last position was worked out by dead reckoning (from its speed and course), not read from a receiver.",
  inoperative: "Its last report says its positioning system was not working: the position may be stale or wrong.",
};

/** A reach under this is inside AIS's own 10 m-or-worse position: not worth a sentence. */
const MIN_REACH_KM = 0.1;
const pad3 = (deg: number) => String(Math.round(deg) % 360).padStart(3, "0");
const knots = (kn: number) => `${kn.toFixed(kn < 10 ? 1 : 0)} knots (${Math.round(kn * 1.852)} km/h)`;
const kmWords = (km: number) => (km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`);

/** "12 knots on course 095°. Its crew's status: under way using its engine." The status is typed in by the crew and
 * may disagree with the speed (a moored ship still "under way"), so it is said as theirs. */
function leadOf(ship: Ship): string {
  const { speedKn, courseDeg, status } = ship.last;
  const moving = speedKn === null ? "Speed not given" : speedKn < 0.5 ? "Not moving" : `${knots(speedKn)}${courseDeg !== null ? ` on course ${pad3(courseDeg)}°` : ""}`;
  const state = navStatusWords(status);
  return `${moving}.${state ? ` Its crew's status: ${state}.` : ""}`;
}

const FOLLOW_ENDED = {
  "not-drawn": "Following stopped: it is not drawn at the clock's time.",
  "let-go": "Following stopped.",
} as const;

/** "Follow it", kept in place while the ship is not drawn (said why), and one status line always mounted. */
function FollowAction({ drawn, following, ended, onFollow }: { drawn: boolean; following: boolean; ended: Props["followEnded"]; onFollow: (on: boolean) => void }) {
  const status = following ? "Following it, with a line through where it was seen this visit."
    : ended ? FOLLOW_ENDED[ended] : drawn ? "" : "It can be followed once it is drawn at the clock's time.";
  return (
    <>
      <div className="card-actions">
        <button type="button" className={following ? "tile-button" : "sign-button small"} aria-pressed={following}
          aria-disabled={!drawn && !following} onClick={() => { if (drawn || following) onFollow(!following); }}>
          <Icon name="follow" size={18} /><span>Follow it</span>
        </button>
      </div>
      <p role="status" className="drawer-note follow-status">{status}</p>
    </>
  );
}

export function ShipCard({ mmsi, ship, mark, vessel, following, followEnded, onFollow, now, onBack, onClose }: Props) {
  const v = vessel.state === "ready" ? vessel.vessel : null;
  const aircraft = ship?.kind === "sar-aircraft";
  const kicker = aircraft ? "Search-and-rescue aircraft" : shipTypeWords(v?.shipType ?? null) ?? "Ship";
  const title = v?.name ?? `${aircraft ? "Aircraft" : "Ship"} ${mmsi}`;
  if (ship === undefined) {
    return (
      <Card cardKey={`ship-${mmsi}`} kicker={kicker} title={title} onBack={onBack} onClose={onClose}
        sub="Asking Digitraffic for the ships…">
        <p className="card-plain small faint">MMSI {mmsi}.</p>
      </Card>
    );
  }
  if (!ship) {
    return (
      <Card cardKey={`ship-${mmsi}`} kicker={kicker} title={title} onBack={onBack} onClose={onClose}
        sub="Digitraffic has had no report of it within the hour, so it is not drawn. It may be out of its receivers' reach.">
        <p className="card-plain small faint">MMSI {mmsi}.</p>
      </Card>
    );
  }
  const last = ship.last;
  const reported = ageSentence(new Date(last.atMs), now);
  const source = SOURCE[last.source];
  return (
    <Card cardKey={`ship-${mmsi}`} kicker={kicker} title={title} onBack={onBack} onClose={onClose} peek={following}
      sub={<>Last reported {reported.replace(/^as of /, "at ")}. {leadOf(ship)}</>}>
      {mark?.reachKm != null && mark.reachKm >= MIN_REACH_KM && (
        <p className="card-plain">
          Since then, at that speed, it could be up to {kmWords(mark.reachKm)} from where it reported: the ring on the globe.
        </p>
      )}
      {mark === null && <p className="card-plain">Not drawn at the clock's time: it had not yet been seen this visit then.</p>}
      <dl className="readout">
        {last.headingDeg !== null && <div><dt>Heading</dt><dd>{pad3(last.headingDeg)}°</dd></div>}
        {v?.destination && <div><dt>Bound for</dt><dd>{v.destination}</dd></div>}
        {v?.eta && <div><dt>Arriving</dt><dd>{etaWords(v.eta)}</dd></div>}
        {v?.draughtM != null && <div><dt>Draught</dt><dd>{v.draughtM.toFixed(1)} m</dd></div>}
        {v?.lengthM != null && <div><dt>Length</dt><dd>{v.lengthM} m{v.beamM != null ? ` × ${v.beamM} m` : ""}</dd></div>}
        {v?.callSign && <div><dt>Call sign</dt><dd>{v.callSign}</dd></div>}
        {v?.imo != null && <div><dt>IMO</dt><dd>{v.imo}</dd></div>}
        <div><dt>MMSI</dt><dd>{mmsi}</dd></div>
      </dl>
      {vessel.state === "loading" && <p className="card-plain small faint">Asking Digitraffic for its name and type…</p>}
      {vessel.state === "failed" && <p className="card-plain small faint">Its name and type did not load.</p>}
      <FollowAction drawn={mark !== null} following={following} ended={followEnded} onFollow={onFollow} />
      <Deeper title="How sure">
        <p>
          A ship's position is its own report, by AIS, from its positioning receiver ({last.accuracy === "high" ? "within about 10 m, it says" : "worse than about 10 m, it says"}).
          {source ? ` ${source}` : ""} Its name, destination and arrival are typed in by its crew and are often out of date.
        </p>
        <p>
          Between two reports seen this visit it is drawn along the shortest path; after the last, where that report put
          it, never beyond. The ring is how far it could have gone since at its reported speed, not where it went.
        </p>
        <p className="small faint">Source: Fintraffic / digitraffic.fi, license CC 4.0 BY.</p>
      </Deeper>
    </Card>
  );
}

/** A ship's link opened while ships are off: nothing has been asked of Digitraffic, and it says how to ask. */
export function ShipsOffCard({ mmsi, onTurnOn, onBack, onClose }: { mmsi: number; onTurnOn: () => void; onBack: (() => void) | null; onClose: () => void }) {
  return (
    // Its own key: once ships are on, the ship's card takes its place and the focus moves to its heading.
    <Card cardKey={`ship-off-${mmsi}`} kicker="Ship" title={`Ship ${mmsi}`} onBack={onBack} onClose={onClose}
      sub="Ships are off, so this ship is not shown.">
      <p className="card-plain">
        Turning them on asks meri.digitraffic.fi for the ships around Finland and the Baltic about once a minute; until
        then your browser does not contact it.
      </p>
      <div className="card-actions">
        <button type="button" className="tile-button" onClick={onTurnOn}>Turn ships on</button>
      </div>
    </Card>
  );
}
