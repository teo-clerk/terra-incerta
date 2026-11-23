// The ships' plate (fusion phase 7, stage 1): where they come from and how fresh, how many are drawn at the clock's
// time, and how to read a mark.

import { useMemo } from "react";
import { ageSentence } from "../feeds/state";
import type { Fleet } from "./ais";
import type { ShipFeedView } from "./feed";
import { shipMarkAt } from "./marks";

type Props = {
  view: ShipFeedView;
  atMs: number;
  now: Date;
  onOpenLayers: () => void;
};

/** Counted every ten seconds of the clock, not every frame: the number is read, not watched. */
const COUNT_GRAIN_MS = 10_000;

function drawnAt(fleet: Fleet, atMs: number, nowMs: number): number {
  let n = 0;
  for (const ship of fleet.values()) if (shipMarkAt(ship, atMs, nowMs)) n += 1;
  return n;
}
/** The clock counts as ahead of now past this (it is set by hand to the minute). */
const AHEAD_MS = 2 * 60_000;

/** What the plate says aloud: only when the feed's state changes, never as its age ticks on. */
export function shipsStatus(view: ShipFeedView): string {
  if (view.state === "loading") return "Asking Digitraffic for the ships…";
  if (view.state === "failed") return view.throttled ? "Digitraffic asked to be asked less often." : "The ships did not load.";
  if (view.state === "stale") return "Digitraffic has not answered lately.";
  return "Ships drawn.";
}

/** The plate's line on where the ships come from and how fresh they are. */
export function shipsWhen(view: ShipFeedView, now: Date): string {
  if (view.state === "loading") return "Asking Digitraffic for the ships…";
  if (view.state === "failed") {
    return view.throttled ? "Digitraffic asked to be asked less often; trying again shortly." : `The ships did not load: ${view.message ?? "no answer"}. Trying again shortly.`;
  }
  const as = view.updatedMs === null ? "" : `, ${ageSentence(new Date(view.updatedMs), now)}`;
  if (view.state === "stale") return `Digitraffic has not answered lately: the ships are its reports${as}.`;
  return `Reports from Digitraffic${as}.`;
}

export function ShipsPlate({ view, atMs, now, onOpenLayers }: Props) {
  const grain = Math.floor(atMs / COUNT_GRAIN_MS);
  const nowGrain = Math.floor(now.getTime() / COUNT_GRAIN_MS);
  const drawn = useMemo(() => drawnAt(view.fleet, grain * COUNT_GRAIN_MS, nowGrain * COUNT_GRAIN_MS), [view.fleet, grain, nowGrain]);
  const ahead = atMs - now.getTime() > AHEAD_MS;
  const ready = view.state === "live" || view.state === "stale";
  return (
    <section className="plate key-plate" aria-label="Key for the ships">
      <button type="button" className="key-head link-button" onClick={onOpenLayers}>
        <span className="plate-label">Ships</span> <span className="plate-what">around Finland and the Baltic</span>
      </button>
      <span className={view.state === "failed" || view.state === "stale" ? "plate-when key-failing" : "plate-when"}>{shipsWhen(view, now)}</span>
      <span className="visually-hidden" role="status">{shipsStatus(view)}</span>
      {ready && (
        <span className="key-classes">
          <span className="legend-row"><span className="ink ship-ink ship-arrow" aria-hidden="true" />Pointing along its heading</span>
          <span className="legend-row"><span className="ink ship-ink ship-dot" aria-hidden="true" />No direction given</span>
          <span className="key-note">
            {ahead
              ? `The clock is ahead of now: ${drawn === 1 ? "1 ship is" : `${drawn.toLocaleString("en-GB")} ships are`} drawn where they last reported,`
              : `${drawn === 1 ? "1 ship" : `${drawn.toLocaleString("en-GB")} ships`} drawn at the clock's time from their reports this visit,`}
            {" "}fainter as a report ages, gone an hour after it.
            {view.skipped > 0 && ` ${view.skipped} report${view.skipped === 1 ? "" : "s"} could not be read.`}
          </span>
        </span>
      )}
    </section>
  );
}
