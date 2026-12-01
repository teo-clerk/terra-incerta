// The road cameras' row in the Layers list (fusion phase 8, stage 2): its switch, which names the host a camera's card
// asks before anything is asked (as the ships' row does), what is drawn and how sure, and its credit. The list comes
// from this site; only a card, once opened, asks Digitraffic for a picture.

import { CAMERAS_STATUS, type CamerasState } from "./useCameras";
import { LayerThumb } from "../globe/LayerThumb";

type Props = {
  on: boolean;
  state: CamerasState;
  onToggle: (on: boolean) => void;
  onRetry: () => void;
};

const HOST = "weathercam.digitraffic.fi";

export function CamerasRow({ on, state, onToggle, onRetry }: Props) {
  return (
    <section aria-labelledby="layers-ground">
      <h3 id="layers-ground" className="drawer-h">On the ground</h3>
      <ul className="layer-list">
        <li className={on ? "layer-card on" : "layer-card"}>
          <div className="layer-title">
            <input id="layer-cameras" type="checkbox" className="switch" checked={on} aria-describedby="layer-cameras-asks"
              onChange={(e) => onToggle(e.target.checked)} />
            <label htmlFor="layer-cameras">Road cameras in Finland</label>
            <span className="badge badge-official" title="Fintraffic's own cameras, as Digitraffic publishes them.">Official</span>
          </div>
          <LayerThumb id="cameras" />
          <p className="layer-line">Fintraffic&rsquo;s road weather cameras · about a picture every 10 minutes, shown when a camera is opened</p>
          {/* What the host sees is said beside the switch, before any press; the whole sentence opens the disclosure. */}
          <p className="layer-line" id="layer-cameras-asks">{`Opening a camera shows ${HOST} your IP address`}</p>
          <p className="visually-hidden" role="status">{on ? CAMERAS_STATUS[state] : ""}</p>
          {on && state === "failed" && (
            <p className="caveat">{CAMERAS_STATUS.failed} <button type="button" className="link-button" onClick={onRetry}>Try again</button></p>
          )}
          <details className="deeper">
            <summary>What it is, and how sure</summary>
            <p>{`Opening a camera asks ${HOST} for its newest picture, so it sees your IP address and which camera and view; until then your browser does not contact it.`}</p>
            <p>
              Fintraffic, Finland&rsquo;s traffic agency, keeps about 800 cameras by its roads to watch the road&rsquo;s surface and the
              weather. A scheduled job takes their list from Digitraffic (where each is, and which ways it looks); this site never
              fetches or keeps a picture. Opening a camera&rsquo;s card asks for that camera&rsquo;s newest picture, as do choosing
              another view and &ldquo;Newest picture&rdquo;; a card opened from a shared link waits for a press. Nothing asks again
              by itself.
            </p>
            <dl className="meta">
              <dt>Producer</dt><dd>Fintraffic, through Digitraffic</dd>
              <dt>Licence</dt>
              <dd>
                <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC 4.0 BY</a>
                {" "}(&ldquo;Source: Fintraffic / digitraffic.fi, license CC 4.0 BY&rdquo;)
              </dd>
              <dt>Data date</dt><dd>Each picture&rsquo;s time, on its card</dd>
            </dl>
          </details>
        </li>
      </ul>
    </section>
  );
}
