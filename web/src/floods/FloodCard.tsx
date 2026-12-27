// A flood extent's card: what was mapped, from which image and how long ago, that it is not a live measurement, how
// much of it is drawn, EMS's credit and its page for the activation, and how far an extent is to be trusted.

import { ageSentence } from "../feeds/state";
import { Card, Deeper } from "../ui/Card";
import { floodRecent, type Flood } from "./flood";
import {
  activationUrl, ageWords, areaTitle, CAVEAT, CREDIT_WORDS, drawnWords, emsCredit, floodSummary, imageDates, isLate, LATE_WORDS, laterWords, MOVED_CAVEAT,
  notDrawnWords, productWords, shortWords,
} from "./words";

type Props = {
  flood: Flood;
  /** When the job last checked the source. */
  trueAt: Date;
  /** The globe's clock. */
  at: Date;
  now: Date;
  onBack: (() => void) | null;
  onClose: () => void;
};

export function FloodCard({ flood: f, trueAt, at, now, onBack, onClose }: Props) {
  const nowMs = now.getTime();
  const url = activationUrl(f.activation);
  const short = shortWords(f), notDrawn = notDrawnWords(f, trueAt, at);
  return (
    <Card cardKey={`flood-${f.id}`} kicker="Flood extent · Copernicus EMS" title={areaTitle(f)} sub={floodSummary(f, nowMs)} onBack={onBack} onClose={onClose}>
      <p className="sheet-small">{CAVEAT}</p>
      {!floodRecent(f, nowMs) && <p className="sheet-small">{MOVED_CAVEAT}</p>}
      {notDrawn && <p className="sheet-small">{notDrawn}</p>}
      <dl className="readout">
        <div className="readout-wide"><dt>Activation</dt><dd>{f.activation}{f.activation_name && `, ${f.activation_name}`}</dd></div>
        <div className="readout-wide"><dt>Area of interest</dt><dd>{f.aoi}{f.aoi_name && `, ${f.aoi_name}`}</dd></div>
        <div className="readout-wide"><dt>Product</dt><dd>{productWords(f)}</dd></div>
        <div><dt>Image date</dt><dd>{imageDates(f)}</dd></div>
        <div><dt>Age</dt><dd>{ageWords(f.imagedMs, nowMs)}</dd></div>
        <div className="readout-wide"><dt>Images from</dt><dd>{[f.sensors.join(", "), f.resolutions.join(", ")].filter(Boolean).join("; ") || "not given"}</dd></div>
        <div className="readout-wide"><dt>Drawn here</dt><dd>{drawnWords(f)}</dd></div>
      </dl>
      {short && <p className="sheet-small">{short}</p>}
      {isLate(trueAt, now) && <p className="sheet-small">Checked {ageSentence(trueAt, now)}. {LATE_WORDS}</p>}
      {f.later && <p className="sheet-small">{laterWords(f.later)}</p>}
      <p className="sheet-small">{CREDIT_WORDS}, {f.activation}</p>
      <p className="sheet-small"><a href={url} target="_blank" rel="noopener noreferrer">EMS&rsquo;s page for {f.activation}</a> (opens {new URL(url).hostname}).</p>
      <Deeper title="How sure">
        <p>
          An extent is what one moment&rsquo;s image shows. Water under trees and between buildings can be missed, and a dry gap
          can be cloud or ground that was not analysed. Monitoring maps map the same place again, so only the newest is used
          here, and areas must not be added up.
        </p>
        <p>Read through a mirror of the EMS packages, not from EMS itself, checked {ageSentence(trueAt, now)}. EMS&rsquo;s own credit for this map: {emsCredit(f)}.</p>
      </Deeper>
    </Card>
  );
}
