// The air's rows in the Layers list (fusion phase 7, stage 4): the still picture of aircraft and the interference
// map, each with its switch, what is drawn and how sure, and its credit. Both files come from this site, written by
// one scheduled scan; the browser asks no new host.

import { AIRCRAFT_STATUS, type AircraftState } from "../aircraft/useAircraft";
import { GNSS_STATUS, type GnssState } from "./useGnss";
import { LayerThumb } from "../globe/LayerThumb";

type Row<S> = {
  on: boolean;
  state: S;
  onToggle: (on: boolean) => void;
  onRetry: () => void;
};

const ODBL = (
  <>
    <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener noreferrer">ODbL 1.0</a>
    {" "}(“Aircraft data: adsb.lol contributors, ODbL 1.0”); the file is a derived database under the same licence.
  </>
);

function AircraftRow({ on, state, onToggle, onRetry }: Row<AircraftState>) {
  return (
    <li className={on ? "layer-card on" : "layer-card"}>
      <div className="layer-title">
        <input id="layer-aircraft" type="checkbox" className="switch" checked={on} onChange={(e) => onToggle(e.target.checked)} />
        <label htmlFor="layer-aircraft">Aircraft over Europe</label>
        <span className="badge badge-official" title="Each aircraft's own report of where it was, as adsb.lol's receivers heard it.">Reported</span>
      </div>
      <LayerThumb id="aircraft" />
      <p className="layer-line">A still picture from one scan every three hours, each aircraft where it was heard · up to three hours old</p>
      <p className="visually-hidden" role="status">{on ? AIRCRAFT_STATUS[state] : ""}</p>
      {on && state === "failed" && (
        <p className="caveat">{AIRCRAFT_STATUS.failed} <button type="button" className="link-button" onClick={onRetry}>Try again</button></p>
      )}
      <details className="deeper">
        <summary>What it is, and how sure</summary>
        <p>
          Aircraft broadcast where they are, by ADS-B, from their own satellite navigation. A scheduled job asks adsb.lol, a
          community network of receivers, for the aircraft within 250 nautical miles of 18 points over Europe, and keeps
          those in the air with what their card shows. Each is drawn where it was heard, turned to its track: a still
          picture, never moved on, fainter as it ages and gone three hours after it, when the next scan replaces it.
        </p>
        <p>
          Aircraft no receiver heard are not in it. Military aircraft, and those whose owners asked not to be shown, are
          left out; registrations are not kept, and positions are rounded to about 110 m.
        </p>
        <dl className="meta">
          <dt>Producer</dt><dd>adsb.lol contributors</dd>
          <dt>Licence</dt><dd>{ODBL}</dd>
          <dt>Data date</dt><dd>The scan's time, on the plate</dd>
        </dl>
      </details>
    </li>
  );
}

function GnssRow({ on, state, onToggle, onRetry }: Row<GnssState>) {
  return (
        <li className={on ? "layer-card on" : "layer-card"}>
          <div className="layer-title">
            <input id="layer-gnss" type="checkbox" className="switch" checked={on} onChange={(e) => onToggle(e.target.checked)} />
            <label htmlFor="layer-gnss">Navigation reported by aircraft</label>
            <span className="badge badge-official" title="What aircraft reported of their own navigation, as adsb.lol's receivers heard it.">Reported</span>
          </div>
          <LayerThumb id="gnss" />
          <p className="layer-line">Where aircraft over Europe reported low navigation accuracy, one scan every three hours · cells of about 14,600 km²</p>
          <p className="visually-hidden" role="status">{on ? GNSS_STATUS[state] : ""}</p>
          {on && state === "failed" && (
            <p className="caveat">
              {GNSS_STATUS.failed}{" "}
              <button type="button" className="link-button" onClick={onRetry}>Try again</button>
            </p>
          )}
          <details className="deeper">
            <summary>What it is, and how sure</summary>
            <p>
              Aircraft report how sure they are of their own position, by ADS-B, many times a minute. A scheduled job asks
              adsb.lol, a community network of receivers, for the aircraft within 250 nautical miles of 18 points over
              Europe, and counts in each cell those that reported low accuracy. The cells are coloured by gpsjam.org's
              bands. Several aircraft reporting it at once in one place is the pattern GPS jamming or spoofing leaves,
              but it is not proof: equipment faults report it too.
            </p>
            <p>
              One scan is one moment. It is drawn for six hours after it, fading. Cells with too few aircraft to tell are
              barely shaded, and nothing is drawn where no aircraft were heard.
            </p>
            <dl className="meta">
              <dt>Producer</dt><dd>adsb.lol contributors; counted here</dd>
              <dt>Licence</dt>
              <dd>{ODBL} The classifier and bands are ported from God's Eye View (MIT); the bands are gpsjam.org's.</dd>
              <dt>Data date</dt><dd>The scan's time, on the plate</dd>
            </dl>
          </details>
        </li>
  );
}

export function AirRows({ aircraft, gnss }: { aircraft: Row<AircraftState>; gnss: Row<GnssState> }) {
  return (
    <section aria-labelledby="layers-air">
      <h3 id="layers-air" className="drawer-h" tabIndex={-1}>In the air</h3>
      <ul className="layer-list">
        <AircraftRow {...aircraft} />
        <GnssRow {...gnss} />
      </ul>
    </section>
  );
}
