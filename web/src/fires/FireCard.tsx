// A FIRMS fire no EONET wildfire matches (fusion phase 4, stage 3): who saw it, when and how strong; what a detection
// is and is not; and "See the newest picture here", which opens the point card at its centre (the 10 m picture still
// waits for that card's own press).

import { ageSentence } from "../feeds/state";
import type { FeedFile } from "../feeds/load";
import { Card, Deeper } from "../ui/Card";
import { fireSummary, mw, type Fire, type FireRecords } from "./fire";

export const DETECTION_IS = "A detection is one 375 m (VIIRS) or 1 km (MODIS) pixel hotter than its surroundings when a satellite passed over. A gas flare, a volcano or a hot industrial roof can be one; a fire under thick cloud or smoke is missed, and a small or cool one can be. Detections of low confidence are left out. Fire radiative power (MW) is the heat a pixel gave off at that moment.";

type Props = {
  fire: Fire;
  name: string;
  /** The EONET wildfire within 10 km of it, if any (its card tells every detection near it). */
  wildfire: string | null;
  file: FeedFile<FireRecords>;
  now: Date;
  onGround: () => void;
  onBack: (() => void) | null;
  onClose: () => void;
};

export function FireCard({ fire: f, name, wildfire, file, now, onGround, onBack, onClose }: Props) {
  return (
    <Card cardKey={`fire-${f.id}`} kicker="Fire · NASA FIRMS" title={name} sub={fireSummary(f)} onBack={onBack} onClose={onClose}>
      <dl className="readout">
        <div><dt>Detections</dt><dd>{f.detections.toLocaleString("en-GB")}</dd></div>
        <div><dt>Strongest</dt><dd>{mw(f.frpMax)}</dd></div>
        <div><dt>All together</dt><dd>{mw(f.frpSum)}</dd></div>
        <div><dt>At night</dt><dd>{f.night} of {f.detections}</dd></div>
        <div className="readout-wide"><dt>Across</dt><dd>{f.spanKm < 1 ? "under 1 km (one pixel or a few)" : `${f.spanKm.toFixed(1)} km`}</dd></div>
      </dl>
      {f.areaKm > 0 && (
        <p className="sheet-small">
          One part of a burning area about {f.areaKm} km across. Detections there are split into pieces of at most 30 km, so
          each mark is one place rather than a region.
        </p>
      )}
      <div className="card-actions">
        <button type="button" className="sign-button small" onClick={onGround}><span>See the newest picture here</span></button>
      </div>
      <p className="sheet-small">Opens the ground at the fire&rsquo;s centre; nothing is asked of the picture archive before that card&rsquo;s own press.</p>
      <Deeper title="What a detection is"><p>{DETECTION_IS}</p></Deeper>
      <Deeper title="How sure">
        <p>
          {wildfire ? `It is within 10 km of ${wildfire} in NASA EONET's list, whose card counts every detection near it.`
            : "No wildfire in NASA EONET's list is within 10 km of it."} {file.attribution}; the newest
          detection in the file is from {ageSentence(file.trueAt, now).replace(/^as of /, "")}.
          {file.partial.length > 0 && ` Missing from this file: ${file.partial.join(", ")}.`}
        </p>
      </Deeper>
    </Card>
  );
}
