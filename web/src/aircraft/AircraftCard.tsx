// An aircraft's card (fusion phase 7, stage 4): what its own report said when the scan heard it, where the position
// came from, and how far it has flown since: a still picture is where it was, not where it is.

import { ageSentence } from "../feeds/state";
import { Card, Deeper } from "../ui/Card";
import type { LoadedAircraft, Plane } from "./file";
import { altitudeWords, planeLead, planeTitle, sinceWords, sourceWords, speedWords, trackWords } from "./words";

type Props = {
  id: string;
  aircraft: LoadedAircraft;
  plane: Plane | null;
  /** Whether the picture's switch is on (a card reached by Back may outlive it). */
  on: boolean;
  now: Date;
  onTurnOn: () => void;
  onBack: (() => void) | null;
  onClose: () => void;
};

/** A card reached while the picture is off: says so, and turns it on (its file is this site's; no one else is asked). */
function PictureOff({ onTurnOn }: { onTurnOn: () => void }) {
  return (
    <p className="card-plain">
      The aircraft are off, so this one is not drawn.{" "}
      <button type="button" className="link-button" onClick={onTurnOn}>Turn the aircraft on</button>
    </p>
  );
}

export function AircraftCard({ id, aircraft, plane, on, now, onTurnOn, onBack, onClose }: Props) {
  if (!plane) {
    return (
      <Card cardKey={`air-${id}`} kicker="Aircraft" title={`Aircraft ${id.replace("~", "").toUpperCase()}`} onBack={onBack} onClose={onClose}
        sub={`Not in the picture ${ageSentence(new Date(aircraft.scanMs), now)}: aircraft move on, and the picture is made again every three hours.`}>
        <p className="card-plain small faint">Aircraft data: adsb.lol contributors, ODbL 1.0.</p>
      </Card>
    );
  }
  const since = sinceWords(plane.gsKt, now.getTime() - plane.atMs);
  return (
    <Card cardKey={`air-${id}`} kicker={plane.type ? `Aircraft · ${plane.type}` : "Aircraft"} title={planeTitle(plane)} onBack={onBack} onClose={onClose}
      sub={`${planeLead(plane)} ${ageSentence(new Date(plane.atMs), now).replace(/^as of [^,]+, /, "That was ")}.`}>
      {since && <p className="card-plain">{since} The mark is where it was heard.</p>}
      {!on && <PictureOff onTurnOn={onTurnOn} />}
      <dl className="readout">
        {plane.callsign && <div><dt>Callsign</dt><dd>{plane.callsign}</dd></div>}
        {plane.type && <div><dt>Type</dt><dd>{plane.type} (ICAO code)</dd></div>}
        <div><dt>Altitude</dt><dd>{altitudeWords(plane.altFt)}</dd></div>
        {plane.gsKt !== null && <div><dt>Ground speed</dt><dd>{speedWords(plane.gsKt)}</dd></div>}
        {plane.track !== null && <div><dt>Track</dt><dd>{trackWords(plane.track)}</dd></div>}
        <div><dt>Address</dt><dd>{plane.id.replace("~", "").toUpperCase()}</dd></div>
      </dl>
      <Deeper title="How sure">
        <p>{sourceWords(plane.source)} The altitude is barometric, from the air's pressure, as aircraft fly by it.</p>
        <p>
          The picture is one scan of adsb.lol's receivers over {aircraft.scan.circles.length} circles of 250 nautical miles; an
          aircraft no receiver heard is not in it. Military aircraft, and those whose owners asked not to be shown, are left
          out.
        </p>
        <p className="small faint">Aircraft data: adsb.lol contributors, ODbL 1.0.</p>
      </Deeper>
    </Card>
  );
}
