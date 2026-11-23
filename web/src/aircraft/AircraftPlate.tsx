// The aircraft's plate (fusion phase 7, stage 4): which scan, how old, how many, and how to read a mark: a still
// picture, never moved on.

import { ageSentence } from "../feeds/state";
import { aircraftAt, aircraftSpan, type LoadedAircraft } from "./file";

type Props = {
  aircraft: LoadedAircraft;
  atMs: number;
  now: Date;
  onOpenLayers: () => void;
};

export function AircraftPlate({ aircraft, atMs, now, onOpenLayers }: Props) {
  const at = aircraftAt(aircraft.scanMs, atMs, now.getTime());
  const n = aircraft.planes.length;
  return (
    <section className="plate key-plate" aria-label="Key for the aircraft">
      <button type="button" className="key-head link-button" onClick={onOpenLayers}>
        <span className="plate-label">Aircraft</span> <span className="plate-what">over Europe, a still picture</span>
      </button>
      <span className={at.draw ? "plate-when" : "plate-when key-failing"}>
        {at.draw
          ? `${n === 1 ? "1 aircraft" : `${n.toLocaleString("en-GB")} aircraft`} heard by adsb.lol, ${ageSentence(new Date(aircraft.scanMs), now)}.`
          : `Nothing at the clock's time: this picture covers ${aircraftSpan(aircraft.scanMs).covers}.`}
      </span>
      {at.draw && (
        <span className="key-classes">
          <span className="legend-row"><span className="ink aircraft-ink aircraft-plane" aria-hidden="true" />Pointing along its track</span>
          <span className="legend-row"><span className="ink aircraft-ink aircraft-dot" aria-hidden="true" />No track given</span>
          <span className="key-note">Each where it was heard, not where it is now; fainter as the picture ages, gone three hours after it.</span>
        </span>
      )}
    </section>
  );
}
