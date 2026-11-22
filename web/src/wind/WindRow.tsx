// The wind's row in the Layers list (fusion phase 5, stage 3): its switch, what is drawn and how sure, and its credit.
// Its code and file are fetched from this site the first time it is switched on.

import { useEffect, useRef, useState } from "react";
import { OriginBadge } from "../ui/OriginBadge";
import type { WindState } from "./useWind";

type Props = {
  on: boolean;
  state: WindState;
  onToggle: (on: boolean) => void;
  onRetry: () => void;
};

export const WIND_STATUS: Record<WindState, string> = {
  off: "", ready: "", loading: "Loading the wind forecast…", failed: "The wind forecast did not load.",
};

export function WindRow({ on, state, onToggle, onRetry }: Props) {
  // "Try again" stays (inert while loading) once pressed, so focus is not dropped when it starts loading; when the file
  // is in, focus goes to the switch.
  const [retried, setRetried] = useState(false);
  const retryFocused = useRef(false);
  const toggle = useRef<HTMLInputElement>(null);
  const loading = state === "loading";
  useEffect(() => {
    if (state === "ready" && retryFocused.current) toggle.current?.focus();
    if (state === "ready") retryFocused.current = false;
  }, [state]);
  return (
    <section aria-labelledby="layers-wind">
      <h3 id="layers-wind" className="drawer-h">Weather in motion</h3>
      <ul className="layer-list">
        <li className={on ? "layer-card on" : "layer-card"}>
          <div className="layer-title">
            <input ref={toggle} id="layer-wind" type="checkbox" className="switch" checked={on} onChange={(e) => onToggle(e.target.checked)} />
            <label htmlFor="layer-wind">Wind at 10 m</label>
            <OriginBadge origin="forecast" />
          </div>
          <p className="layer-line">NOAA's global forecast, steps three hours apart, blended to the clock's time · 1° grid (about 110 km)</p>
          <p className="visually-hidden" role="status">{on ? WIND_STATUS[state] : ""}</p>
          {on && (state === "failed" || loading) && (
            <p className={state === "failed" ? "caveat" : "layer-line"}>
              <span aria-hidden="true">{WIND_STATUS[state]}</span>{" "}
              {(state === "failed" || retried) && (
                <button type="button" className="link-button" aria-disabled={loading}
                  onFocus={() => { retryFocused.current = true; }} onBlur={() => { retryFocused.current = false; }}
                  onClick={() => { if (!loading) { setRetried(true); onRetry(); } }}>Try again</button>
              )}
            </p>
          )}
          <details className="deeper">
            <summary>What it is, and how sure</summary>
            <p>
              The wind 10 m above the ground from NOAA's Global Forecast System: the newest complete run (one every six
              hours), its first seven steps three hours apart, the two around the clock's time blended in a straight
              line. A forecast, not a measurement: its errors grow with the hours ahead. The 1° grid shows the large
              flow (fronts, trade winds, storms), not gusts, valleys or sea breezes.
            </p>
            <p>
              Trails are drawn on the ground at a pace scaled to the view, brighter where it blows harder; with reduced
              motion, still lines. The speed and direction are read under a mouse cursor only.
            </p>
            <dl className="meta">
              <dt>Producer</dt><dd>NOAA NCEP Global Forecast System, via NOAA Open Data Dissemination</dd>
              <dt>Licence</dt><dd>Open, attribution requested; rounded here to 0.1 m/s (modified data)</dd>
              <dt>Data date</dt><dd>The run's start, on the plate; each run published about 3 h 40 min after it starts</dd>
            </dl>
          </details>
        </li>
      </ul>
    </section>
  );
}
