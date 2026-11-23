// A cell's card (fusion phase 7, stage 4): what was measured first (aircraft heard, how many reported low accuracy,
// when), then the band, then the reading as suspected interference; how sure, and the credit.

import { ageSentence } from "../feeds/state";
import { Card, Deeper } from "../ui/Card";
import { gnssAt, type GnssCell, type LoadedGnss } from "./file";
import { bandWords, cellAreaKm2, cellLead, cellTitle, LOW_ACCURACY, READING, scanLine } from "./words";

type Props = {
  id: string;
  gnss: LoadedGnss;
  cell: GnssCell | null;
  /** Whether the map's switch is on (a card reached by Back may outlive it). */
  on: boolean;
  atMs: number;
  now: Date;
  /** Opens the place's own card where the cell was clicked (or its middle, from a link). */
  onPlace: () => void;
  onTurnOn: () => void;
  onBack: (() => void) | null;
  onClose: () => void;
};

const KICKER = "Navigation reported by aircraft";

/** A card reached while the map is off: says so, and turns it on (its file is this site's; no one else is asked). */
function MapOff({ onTurnOn }: { onTurnOn: () => void }) {
  return (
    <p className="card-plain">
      The navigation map is off, so this cell is not drawn.{" "}
      <button type="button" className="link-button" onClick={onTurnOn}>Turn the map on</button>
    </p>
  );
}

export function GnssCard({ id, gnss, cell, on, atMs, now, onPlace, onTurnOn, onBack, onClose }: Props) {
  const { scan } = gnss.records;
  const drawn = gnssAt(gnss.scanMs, atMs, now.getTime()).draw;
  if (!cell) {
    return (
      <Card cardKey={`gnss-${id}`} kicker={KICKER} title="No aircraft heard here" onBack={onBack} onClose={onClose}
        sub={`The scan ${ageSentence(new Date(gnss.scanMs), now)} heard no aircraft in this cell.`}>
        <p className="card-plain">{scanLine(scan)}</p>
        {!on && <MapOff onTurnOn={onTurnOn} />}
      </Card>
    );
  }
  return (
    <Card cardKey={`gnss-${id}`} kicker={KICKER} title={cellTitle(cell)} onBack={onBack} onClose={onClose}
      sub={cellLead(cell, scan)}>
      <p className="card-plain">{bandWords(cell.level, cell.percent)}</p>
      <p className="card-plain">{READING}</p>
      {!on && <MapOff onTurnOn={onTurnOn} />}
      {on && !drawn && <p className="card-plain small faint">Not drawn at the clock's time: the map shows a scan for six hours after it.</p>}
      <dl className="readout">
        <div><dt>Aircraft heard</dt><dd>{cell.aircraft}</dd></div>
        <div><dt>Low accuracy</dt><dd>{cell.degraded}</dd></div>
        <div><dt>Cell</dt><dd>about {Math.round(cellAreaKm2(scan.edge_km) / 100) * 100} km²</dd></div>
        <div><dt>Scan</dt><dd>{ageSentence(new Date(gnss.scanMs), now).replace(/^as of /, "")}</dd></div>
      </dl>
      <div className="card-actions">
        <button type="button" className="tile-button" onClick={onPlace}>This place's card</button>
      </div>
      <Deeper title="How sure">
        <p>{LOW_ACCURACY}</p>
        <p>
          Each aircraft is counted once in the scan, from its newest report within the minute, and only if it was in the
          air with ADS-B version 1 or 2, reporting these values itself. The share is gpsjam.org's: the aircraft reporting
          low accuracy, less one, over all heard. One scan is one moment over {scan.circles.length} circles of 250
          nautical miles; aircraft heard by no receiver of adsb.lol's are not counted.
        </p>
        <p className="small faint">
          Aircraft data: adsb.lol contributors, ODbL 1.0. The classifier and bands are ported from God's Eye View (MIT);
          the bands are gpsjam.org's.
        </p>
      </Deeper>
    </Card>
  );
}
