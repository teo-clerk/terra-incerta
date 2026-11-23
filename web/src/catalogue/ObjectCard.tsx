// A catalogue object's card: its class and name, whether it is drawn at the clock's time and why not, its orbit from
// the elements alone, and one tap deeper where the elements come from, how old they are against the clock, and that
// its position error is not measured here (the curated satellites' is).

import { ageSentence } from "../feeds/state";
import { MAX_UNMEASURED_AGE_DAYS } from "../uncertainty/ink";
import { Card, Deeper } from "../ui/Card";
import { Icon } from "../ui/Icon";
import { CLASS_NAMES } from "./classes";
import type { CatalogueObject } from "./decode";
import { elementsWhen, orbitFacts } from "./facts";
import { STATION_MODELS, type StationModel } from "./follow";
import type { FollowState } from "./useFollow";
import { MAX_RECKON_MS, RESAMPLE_MS } from "./resample";
import type { LoadedFeed } from "./loadCatalogue";
import { elementAgeDays, inkAt, STARLINK_NAME } from "./tally";

type Props = {
  object: CatalogueObject;
  loaded: LoadedFeed;
  /** The clock's time: what the globe draws. */
  at: Date;
  /** The wall clock: how old the file is. */
  now: Date;
  /** Following it with its model (the stations with one): the state, and to start or stop. */
  follow: { state: FollowState; onFollow: (on: boolean) => void };
  onBack: (() => void) | null;
  onClose: () => void;
};

/** "Follow it", what is loading, and, once it is drawn, whose model it is and how far to trust where it is drawn. */
function FollowAction({ station, drawn, state, onFollow }: { station: StationModel; drawn: boolean; state: FollowState; onFollow: (on: boolean) => void }) {
  const on = state !== null;
  const status = state?.model === "loading" ? `Loading the station’s model (${station.megabytes.toFixed(1)} MB) from this site…`
    : state?.model === "failed" ? "The station’s model could not be loaded; the view follows where it is."
    : state?.model === "ready" ? "Following it, with its model." : "";
  return (
    <>
      {drawn && (
        <div className="card-actions">
          <button type="button" className={on ? "tile-button" : "sign-button small"} aria-pressed={on} onClick={() => onFollow(!on)}>
            <Icon name="follow" size={18} /><span>Follow it</span>
          </button>
        </div>
      )}
      <p role="status" className="drawer-note follow-status">{status}</p>
      {state?.model === "ready" && (
        <p className="drawer-note">
          Drawn at true scale where SGP4 puts it, flying along its path; its real place may be kilometres from there, since its
          position error is not measured here. {station.credit}
        </p>
      )}
    </>
  );
}

/** Perigee and apogee within this are one height. */
const ROUND_ORBIT_KM = 10;
const kmNumber = (v: number) => Math.round(v).toLocaleString("en-GB");

export function ObjectCard({ object, loaded, at, now, follow, onBack, onClose }: Props) {
  const station = STATION_MODELS[object.norad];
  const facts = orbitFacts(object.meanMotion, object.eccentricity, object.inclinationDeg);
  const drawn = inkAt(object, at.getTime()).draw;
  const ageDays = elementAgeDays(object, at.getTime());
  const className = object.cls === "starlink" ? STARLINK_NAME : object.cls ? CLASS_NAMES[object.cls] : "Catalogue object";
  // "to", not a dash: a screen reader reads a dash between numbers as "minus".
  const height = facts.apogeeKm - facts.perigeeKm < ROUND_ORBIT_KM ? `${kmNumber(facts.perigeeKm)} km` : `${kmNumber(facts.perigeeKm)} to ${kmNumber(facts.apogeeKm)} km`;
  const status = drawn
    ? "Drawn from CelesTrak's published elements; its position error is not measured here."
    : `Not drawn at this time: its elements are ${Math.abs(ageDays).toFixed(0)} days ${ageDays >= 0 ? "older than" : "ahead of"} the clock's time, past the ${MAX_UNMEASURED_AGE_DAYS} days this site draws unmeasured elements for.`;
  return (
    <Card cardKey={`obj-${loaded.feed}-${object.norad}`} kicker={className} title={object.name} onBack={onBack} onClose={onClose} sub={status}
      peek={follow.state !== null}>
      <dl className="readout live">
        <div><dt>Orbit</dt><dd>{facts.kind.replace(" orbit", "")}</dd></div>
        <div><dt>One orbit</dt><dd>{facts.periodMin < 600 ? `${facts.periodMin.toFixed(1)} min` : `${(facts.periodMin / 60).toFixed(1)} h`}</dd></div>
        <div><dt>Height</dt><dd>{height}</dd></div>
        <div><dt>Tilt to the equator</dt><dd>{facts.inclinationDeg.toFixed(1)}°</dd></div>
        <div><dt>NORAD number</dt><dd>{object.norad}</dd></div>
        {object.cospar && <div><dt>International designator</dt><dd>{object.cospar}</dd></div>}
      </dl>
      {station && <FollowAction station={station} drawn={drawn} state={follow.state} onFollow={follow.onFollow} />}
      <Deeper title="How it works">
        <p>
          Its place is worked out in your browser from CelesTrak's elements with SGP4, the model they are published for,
          every {RESAMPLE_MS / 1000} s of the clock's time, and carried forward between. When the clock runs too fast for that,
          or is moved far at once, it waits up to {MAX_RECKON_MS / 60_000} minutes of the clock's time for a fresh one and is not
          drawn until then.
        </p>
        <p>Height and period here are from the elements alone, as if the Earth were a sphere; the drawn point uses the full model.</p>
        <p>
          Its ring is one orbit from SGP4, from half an orbit before the clock&rsquo;s time to half after, turned with the
          Earth and with its plane&rsquo;s slow drift, and made again each hour of the clock&rsquo;s time.
        </p>
      </Deeper>
      <Deeper title="How sure">
        <p>{elementsWhen(object.epochMs, at)}.</p>
        <p>
          Its position error is not measured: the curated satellites' is. It fades as its elements age either side of their
          epoch, and is not drawn when they are more than {MAX_UNMEASURED_AGE_DAYS} days from the clock's time.
        </p>
        <p>
          {object.groups.length > 0 ? <>In CelesTrak's groups {object.groups.join(", ")}. </> : null}
          {loaded.attribution}; the file is {ageSentence(loaded.trueAt, now)}.
          {loaded.partial.length > 0 ? ` Kept from an older fetch: ${loaded.partial.join(", ")}.` : ""}
        </p>
      </Deeper>
    </Card>
  );
}
