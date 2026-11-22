// A mapped perimeter no EONET wildfire matches (fusion phase 4, stage 2): its card says what it is, its mapped area and
// containment, when it was discovered and mapped, and how far a perimeter is to be trusted.

import { ageSentence } from "../feeds/state";
import type { FeedFile } from "../feeds/load";
import { formatDate } from "../lib/format";
import { Card, Deeper } from "../ui/Card";
import { kindWords, perimeterSummary, type Perimeter, type PerimeterRecord } from "./perimeter";
import { PERIMETER_CAVEAT } from "./PerimeterSection";

type Props = {
  perimeter: Perimeter;
  /** The EONET wildfire it matches, if any (that wildfire's card tells it too). */
  wildfire: string | null;
  file: FeedFile<PerimeterRecord[]>;
  now: Date;
  onBack: (() => void) | null;
  onClose: () => void;
};

export function PerimeterCard({ perimeter: p, wildfire, file, now, onBack, onClose }: Props) {
  return (
    <Card cardKey={`perimeter-${p.id}`} kicker={`${kindWords(p)} perimeter · NIFC`} title={p.name ?? "Unnamed fire"} onBack={onBack} onClose={onClose}
      sub={perimeterSummary(p)}>
      <dl className="readout">
        {p.state && <div><dt>State</dt><dd>{p.state}</dd></div>}
        {p.discoveredMs !== null && <div><dt>Discovered</dt><dd>{formatDate(new Date(p.discoveredMs))}</dd></div>}
        {p.personnel !== null && <div><dt>People on it</dt><dd>{p.personnel.toLocaleString("en-GB")}</dd></div>}
        {p.cause && <div><dt>Cause</dt><dd>{p.cause}</dd></div>}
        {p.complex && <div className="readout-wide"><dt>Part of</dt><dd>{p.complex}</dd></div>}
      </dl>
      {p.polygons.length === 0 && <p className="sheet-small">Too small to outline at this precision (about 10 m): its mark is its centre.</p>}
      <Deeper title="How sure">
        <p>{PERIMETER_CAVEAT}</p>
        <p>
          {wildfire ? `It is the perimeter of ${wildfire} in NASA EONET's list, drawn under that wildfire's mark.`
            : "No wildfire in NASA EONET's list matches it within 10 km, so it has a mark of its own."} {file.attribution},{" "}
          {ageSentence(file.trueAt, now)}.{file.partial.length > 0 && ` Missing from this file: ${file.partial.join("; ")}.`}
        </p>
      </Deeper>
    </Card>
  );
}
