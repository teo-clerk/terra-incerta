// The mapped perimeters' section of the Events drawer (fusion phase 4, stage 2): a switch, the file's state in one
// status line, and the perimeters no EONET wildfire matches as buttons (the matched ones are inside their wildfire's
// card), largest first.

import { FAMILY_INK } from "../globe/ink";
import { ageSentence } from "../feeds/state";
import { areaSentence, perimeterShownAt, type Perimeter } from "./perimeter";

export type PerimeterLoad =
  | { state: "off" }
  | { state: "loading" }
  | { state: "failed"; message: string }
  | { state: "ready"; perimeters: readonly Perimeter[]; trueAt: Date; partial: readonly string[]; matched: ReadonlySet<string> };

type Props = {
  on: boolean;
  load: PerimeterLoad;
  at: Date;
  now: Date;
  selected: string | null;
  onSwitch: (on: boolean) => void;
  onRetry: () => void;
  onSelect: (p: Perimeter) => void;
};

/** Lists this long start folded. */
const OPEN_UP_TO = 10;

function statusText(load: PerimeterLoad, shown: number, now: Date): string {
  if (load.state === "loading") return "Loading the mapped perimeters from this site…";
  if (load.state === "failed") return `The mapped perimeters did not load (${load.message}).`;
  if (load.state === "off") return "";
  const missing = load.partial.length ? ` Missing from the file: ${load.partial.join("; ")}.` : "";
  if (shown === 0) return `None drawn at the clock's time: the file holds the perimeters ${ageSentence(load.trueAt, now)}, shown for two days either side.${missing}`;
  return `${shown} drawn at the clock's time, ${load.matched.size} of them on wildfires listed above; perimeters ${ageSentence(load.trueAt, now)}.${missing}`;
}

export function PerimeterList({ on, load, at, now, selected, onSwitch, onRetry, onSelect }: Props) {
  const ms = at.getTime();
  const ready = load.state === "ready" ? load : null;
  const shown = ready ? ready.perimeters.filter((p) => perimeterShownAt(p, ready.trueAt.getTime(), ms)) : [];
  const own = ready ? shown.filter((p) => !ready.matched.has(p.id)).sort((a, b) => (b.hectares ?? 0) - (a.hectares ?? 0)) : [];
  return (
    <section aria-labelledby="events-perimeters">
      <div className="event-group-head">
        <span className="event-glyph glyph-perimeter" style={{ color: FAMILY_INK.perimeter }} aria-hidden="true" />
        <h3 id="events-perimeters" className="drawer-h">Mapped perimeters <span className="event-count">{shown.length}</span></h3>
        <input type="checkbox" className="switch" checked={on} aria-label="Show mapped perimeters on the globe" onChange={(e) => onSwitch(e.target.checked)} />
      </div>
      <p className="drawer-note">
        Outlines of the United States&rsquo; current wildfires, from NIFC, fetched by the site&rsquo;s scheduled job. A perimeter on a
        wildfire listed above is drawn under it and told in its card.
      </p>
      <p className="drawer-note" role="status">{on ? statusText(load, shown.length, now) : ""}</p>
      {on && load.state === "failed" && <div className="card-actions"><button type="button" className="tile-button" onClick={onRetry}>Try again</button></div>}
      {on && own.length > 0 && (
        <details className="event-rows" open={own.length <= OPEN_UP_TO}>
          <summary>List the {own.length} with no wildfire above</summary>
          <ul className="sat-list">
            {own.map((p) => (
              <li key={p.id}>
                <button type="button" className={selected === p.id ? "sat-row selected" : "sat-row"} aria-current={selected === p.id || undefined} onClick={() => onSelect(p)}>
                  <span className="event-glyph glyph-perimeter" style={{ color: FAMILY_INK.perimeter }} aria-hidden="true" />
                  <span className="sat-name">{p.name ?? "Unnamed fire"}</span>
                  <span className="sat-kind">{areaSentence(p)}{p.state ? ` · ${p.state}` : ""}</span>
                  <span className="sat-status tone-muted">{p.contained === null ? "" : `${p.contained} %`}</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
