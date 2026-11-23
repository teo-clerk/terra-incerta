// The interference map's plate (fusion phase 7, stage 4): which scan, how old and how much of it answered, and how to
// read a cell's colour.

import { ageSentence } from "../feeds/state";
import { gnssAt, gnssSpan, type LoadedGnss } from "./file";
import { TOO_FEW } from "./style";
import { scanLine } from "./words";

type Props = {
  gnss: LoadedGnss;
  atMs: number;
  now: Date;
  onOpenLayers: () => void;
};

export function GnssPlate({ gnss, atMs, now, onOpenLayers }: Props) {
  const { scan } = gnss.records;
  const at = gnssAt(gnss.scanMs, atMs, now.getTime());
  return (
    <section className="plate key-plate" aria-label="Key for navigation reported by aircraft">
      <button type="button" className="key-head link-button" onClick={onOpenLayers}>
        <span className="plate-label">Navigation reported by aircraft</span> <span className="plate-what">over Europe</span>
      </button>
      <span className={at.draw ? "plate-when" : "plate-when key-failing"}>
        {at.draw
          ? `One scan of adsb.lol, ${ageSentence(new Date(gnss.scanMs), now)}.`
          : `Nothing at the clock's time: this map covers ${gnssSpan(gnss.scanMs).covers}.`}
      </span>
      {at.draw && (
        <span className="key-classes">
          <span className="legend-row"><span className="ink gnss-ink gnss-high" aria-hidden="true" />High: over 10 %</span>
          <span className="legend-row"><span className="ink gnss-ink gnss-medium" aria-hidden="true" />Medium: 2 to 10 %</span>
          <span className="legend-row"><span className="ink gnss-ink gnss-low" aria-hidden="true" />Low: under 2 %</span>
          <span className="legend-row"><span className="ink gnss-ink gnss-few" aria-hidden="true" />Under {TOO_FEW} aircraft</span>
          <span className="key-note">
            The share of aircraft heard in a cell that reported low accuracy, less one. {scanLine(scan)} A red or amber cell
            opens its counts.
          </span>
        </span>
      )}
    </section>
  );
}
