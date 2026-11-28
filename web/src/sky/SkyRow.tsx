// The sky's row at the foot of the Layers list: a switch for the stars and the Milky Way (always on in console mode),
// what is drawn and how sure, and its credits.

import { OriginBadge } from "../ui/OriginBadge";
import type { SkyState } from "./useSky";
import { LayerThumb } from "../globe/LayerThumb";

type Props = {
  on: boolean;
  /** Console mode holds the sky on; the switch then says so. */
  locked: boolean;
  state: SkyState;
  onToggle: (on: boolean) => void;
};

const STATUS: Record<SkyState, string> = {
  off: "", ready: "", loading: "Drawing the sky…", failed: "The sky's files did not load, so space stays black.",
};

export function SkyRow({ on, locked, state, onToggle }: Props) {
  return (
    <section aria-labelledby="layers-sky">
      <h3 id="layers-sky" className="drawer-h">Sky</h3>
      <p className="drawer-note" id="layers-sky-note">{locked ? "On while console mode is on." : "Behind the globe; off, space is plain black."}</p>
      <ul className="layer-list">
        <li className={on ? "layer-card on" : "layer-card"}>
          <div className="layer-title">
            <input id="layer-sky" type="checkbox" className="switch" checked={on} disabled={locked} aria-describedby="layers-sky-note"
              onChange={(e) => onToggle(e.target.checked)} />
            <label htmlFor="layer-sky">Stars and the Milky Way</label>
            <OriginBadge origin="official" />
          </div>
          <LayerThumb id="sky" />
          <p className="layer-line">Catalogue of 1991, its 9,096 stars moved to the clock's date · the Milky Way's glow, photographed for ESO in 2009</p>
          {/* A status only while the sky is asked for; announced from a region kept mounted. */}
          <p className="visually-hidden" role="status">{on ? STATUS[state] : ""}</p>
          {on && state === "loading" && <p className="layer-line" aria-hidden="true">{STATUS.loading}</p>}
          {on && state === "failed" && <p className="caveat" aria-hidden="true">{STATUS.failed}</p>}
          <details className="deeper">
            <summary>What it is, and how sure</summary>
            <p>
              The stars of the Yale Bright Star Catalogue, about every star an eye can see on a dark night, each sized by
              its brightness and coloured by its colour index. The catalogue gives places for the year 2000; they are
              moved to the clock's date by precession, about a third of a degree since then. They are moved once, for the
              clock's date when the sky is first drawn; across the clock's two months they would shift by less than a
              twentieth of a pixel. Behind them is the glow of
              the Milky Way from ESO's panorama, its own stars removed and blurred; it stays at its year-2000 place,
              inside its blur. The files come from this site, fetched the first time the sky is switched on.
            </p>
            <dl className="meta">
              <dt>Producer</dt>
              <dd>Stars: Yale Bright Star Catalogue, 5th Revised Ed. (Hoffleit &amp; Warren 1991), CDS/VizieR V/50. Glow:{" "}
                <a href="https://www.eso.org/public/images/eso0932a/" target="_blank" rel="noopener noreferrer">ESO/S. Brunier</a>
              </dd>
              <dt>Licence</dt>
              <dd>
                Stars: CDS public data, cited as above. Glow:{" "}
                <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>;
                stars removed, blurred and reprojected
              </dd>
              <dt>Data date</dt><dd>Catalogue 1991 (places for the year 2000, moved to the clock's date); panorama 2009</dd>
              <dt>Places</dt><dd>To 0.001° in the catalogue; nutation (under 20″) and proper motion since 2000 left out</dd>
            </dl>
          </details>
        </li>
      </ul>
    </section>
  );
}
