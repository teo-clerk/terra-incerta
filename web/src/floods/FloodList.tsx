// The flood extents' section of the Events drawer: a switch, what the source is and is not, its credit, the file's
// state in one status line, and each area drawn at the clock's time as a button, the newest image first.

import { FAMILY_INK } from "../globe/ink";
import { floodShownAt, type Flood } from "./flood";
import { ageWords, areaTitle, countryWords, CREDIT_WORDS, floodStatus, hectareWords } from "./words";

export type FloodLoad =
  | { state: "off" }
  | { state: "loading" }
  | { state: "failed"; message: string }
  | { state: "ready"; floods: readonly Flood[]; trueAt: Date; mirrorBuilt: Date; receded: number; partial: readonly string[] };

type Props = {
  on: boolean;
  load: FloodLoad;
  at: Date;
  now: Date;
  selected: string | null;
  onSwitch: (on: boolean) => void;
  onRetry: () => void;
  onSelect: (f: Flood) => void;
};

/** Lists this long start folded. */
const OPEN_UP_TO = 10;

function statusText(load: FloodLoad, shown: number, now: Date): string {
  if (load.state === "loading") return "Loading the flood extents from this site…";
  if (load.state === "failed") return `The flood extents did not load (${load.message}).`;
  return load.state === "off" ? "" : floodStatus({ ...load, shown }, now);
}

export function FloodList({ on, load, at, now, selected, onSwitch, onRetry, onSelect }: Props) {
  const ready = load.state === "ready" ? load : null;
  const shown = ready ? ready.floods.filter((f) => floodShownAt(f, ready.trueAt.getTime(), at.getTime())) : [];
  return (
    <section aria-labelledby="events-floods">
      <div className="event-group-head">
        <span className="event-glyph glyph-flood" style={{ color: FAMILY_INK.flood }} aria-hidden="true" />
        <h3 id="events-floods" className="drawer-h">Copernicus EMS observed flood extent <span className="event-count">{shown.length}</span></h3>
        <input type="checkbox" className="switch" checked={on} aria-label="Show Copernicus EMS observed flood extent on the globe" onChange={(e) => onSwitch(e.target.checked)} />
      </div>
      <p className="drawer-note">
        Flooded areas mapped by the EU&rsquo;s Copernicus Emergency Management Service from satellite and aerial images: the
        newest delineation of each area, from the last 90 days. Recent activations only, not a complete archive: the source
        begins at EMSR656 (March 2023) and some packages are missing. Operational reference extents, not a live measurement.
      </p>
      {on && ready && <p className="drawer-note">{[CREDIT_WORDS, ...shown.map((f) => f.activation).filter((a, i, all) => all.indexOf(a) === i)].join(", ")}</p>}
      <p className="drawer-note" role="status">{on ? statusText(load, shown.length, now) : ""}</p>
      {on && load.state === "failed" && <div className="card-actions"><button type="button" className="tile-button" onClick={onRetry}>Try again</button></div>}
      {on && shown.length > 0 && (
        <details className="event-rows" open={shown.length <= OPEN_UP_TO}>
          <summary>{shown.length === 1 ? "List the area" : `List the ${shown.length} areas`}</summary>
          <ul className="sat-list">
            {shown.map((f) => (
              <li key={f.id}>
                <button type="button" className={selected === f.id ? "sat-row selected" : "sat-row"} aria-current={selected === f.id || undefined} onClick={() => onSelect(f)}>
                  <span className="event-glyph glyph-flood" style={{ color: FAMILY_INK.flood }} aria-hidden="true" />
                  <span className="sat-name">{areaTitle(f)}</span>
                  <span className="sat-kind">{[countryWords(f.countries), hectareWords(f.mapped_ha), f.activation].filter(Boolean).join(" · ")}</span>
                  <span className="sat-status tone-muted">{ageWords(f.imagedMs, now.getTime())}</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
