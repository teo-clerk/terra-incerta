// The ships' row in the Layers list (fusion phase 7, stage 1): its switch, which names the host it asks before it is
// pressed (as the rows that ask a new host do), what is drawn and how sure, and its credit. Its state is said aloud by
// the page's one live region for the ships (GlobeView.tsx), not here: the plate may be on screen too.

import type { ShipsState } from "./useShips";
import { LayerThumb } from "../globe/LayerThumb";

type Props = {
  on: boolean;
  state: ShipsState;
  onToggle: (on: boolean) => void;
  onRetry: () => void;
};

const HOST = "meri.digitraffic.fi";

const STATUS: Record<ShipsState, string> = {
  off: "", loading: "Asking Digitraffic for the ships…", live: "", stale: "Digitraffic has not answered lately; the ships shown are older.",
  failed: "The ships did not load.",
};

export function ShipsRow({ on, state, onToggle, onRetry }: Props) {
  return (
    <section aria-labelledby="layers-moving">
      <h3 id="layers-moving" className="drawer-h">Moving things</h3>
      <ul className="layer-list">
        <li className={on ? "layer-card on" : "layer-card"}>
          <div className="layer-title">
            <input id="layer-ships" type="checkbox" className="switch" checked={on} aria-describedby="layer-ships-asks"
              onChange={(e) => onToggle(e.target.checked)} />
            <label htmlFor="layer-ships">Ships around Finland and the Baltic</label>
            <span className="badge badge-official" title="Each ship's own report of where it is, as Digitraffic received it.">Reported</span>
          </div>
          <LayerThumb id="ships" />
          <p className="layer-line">Live AIS reports, each ship drawn where it last said it was · up to an hour old</p>
          {/* The host is named in one line beside the switch; the whole sentence opens the disclosure below. */}
          <p className="layer-line" id="layer-ships-asks">
            {on ? `Asking ${HOST} about once a minute` : `Asks ${HOST} only when on`}
          </p>
          {on && (state === "failed" || state === "stale") && (
            <p className="caveat">
              {STATUS[state]}{" "}
              {state === "failed" && <button type="button" className="link-button" onClick={onRetry}>Try again</button>}
            </p>
          )}
          <details className="deeper">
            <summary>What it is, and how sure</summary>
            <p>
              {on
                ? `Your browser is asking ${HOST} for the ships about once a minute while this page is shown. Turning it off stops that and forgets the ships seen.`
                : `Turning this on asks ${HOST} for the ships; until then your browser does not contact it.`}
            </p>
            <p>
              Ships broadcast where they are by AIS, from their own positioning receiver, every few seconds to minutes.
              Digitraffic, Finland's open traffic data service, gathers what its coastal receivers hear: the Gulf of
              Finland and the Gulf of Bothnia, and part of the Baltic beyond. Small boats and some others carry no AIS,
              so they are not here; out of the receivers' reach, a ship falls silent.
            </p>
            <p>
              Each ship is drawn where its reports this visit put it at the clock's time: between two reports along the
              shortest path, or where the last one was, never beyond it. It fades as that report ages and is not drawn
              an hour after it. A speed AIS marks as not available, or over 60 knots for a ship, is not believed. A
              report can say its position was typed in, worked out by dead reckoning, or that the ship's positioning
              system was not working: the ship's card says so.
            </p>
            <p>
              Your browser asks Digitraffic directly, so it sees your IP address and the time, as any website does, this
              site's address (every request from one site to another carries it), and a generic name for this page.
              Opening a ship's card asks for that ship's name and type, so Digitraffic sees which ship you opened.
              Nothing else of yours, no place you look at and no cookie, is sent.
            </p>
            <dl className="meta">
              <dt>Producer</dt><dd>Fintraffic, Digitraffic marine traffic (AIS)</dd>
              <dt>Licence</dt>
              <dd>
                <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>
                {" "}(“Source: Fintraffic / digitraffic.fi, license CC 4.0 BY”). Changed here: positions between reports are drawn
                along the great circle, and values AIS marks as not available are left out.
              </dd>
              <dt>Data date</dt><dd>Each ship's own report, as Digitraffic received it</dd>
            </dl>
          </details>
        </li>
      </ul>
    </section>
  );
}
