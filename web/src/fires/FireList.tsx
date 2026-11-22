// The fire detections' section of the Events drawer (fusion phase 4, stage 3): a switch, the file's state in one status
// line, and the ten strongest fires no EONET wildfire matches as buttons.

import { useMemo } from "react";
import { FAMILY_INK } from "../globe/ink";
import { ageSentence } from "../feeds/state";
import { formatDate } from "../lib/format";
import { fireShownAt, hhmm, mw, type Fire } from "./fire";

export type FireLoad =
  | { state: "off" }
  | { state: "loading" }
  | { state: "failed"; message: string }
  | { state: "ready"; fires: readonly Fire[]; detections: number; trueAt: Date; matched: ReadonlySet<string>; partial: readonly string[]; minDetections: number };

type Props = {
  on: boolean;
  load: FireLoad;
  at: Date;
  now: Date;
  selected: string | null;
  nameOf: (f: Fire) => string;
  onSwitch: (on: boolean) => void;
  onRetry: () => void;
  onSelect: (f: Fire) => void;
};

const LISTED = 10;
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

function statusText(load: FireLoad, shown: number, at: Date, now: Date): string {
  if (load.state === "loading") return "Loading the fire detections from this site…";
  if (load.state === "failed") return `The fire detections did not load (${load.message}).`;
  if (load.state === "off") return "";
  const span = `the 24 hours to ${hhmm(load.trueAt.getTime())} UTC on ${formatDate(load.trueAt)}`;
  const missing = load.partial.length ? ` Missing: ${load.partial.join(", ")}.` : "";
  const thinned = load.minDetections > 1 ? ` Fires seen fewer than ${load.minDetections} times are not drawn, to keep the globe smooth.` : "";
  if (shown === 0) {
    const before = at.getTime() < load.trueAt.getTime() - DAY_MS;
    return `None drawn at the clock's time: detections cover ${span} only${before ? ", and the clock is before them" : ""}.${missing}`;
  }
  return `${shown.toLocaleString("en-GB")} fires drawn at the clock's time, from ${load.detections.toLocaleString("en-GB")} detections in ${span} (${ageSentence(load.trueAt, now).replace(/^as of [^,]+, /, "")}); ${load.matched.size} near ${load.matched.size === 1 ? "a wildfire" : "wildfires"} listed above.${thinned}${missing}`;
}

export function FireList({ on, load, at, now, selected, nameOf, onSwitch, onRetry, onSelect }: Props) {
  // Up to 20,000 fires: what is drawn can only change once a clock minute, so the filtering waits for a new minute.
  const minute = Math.floor(at.getTime() / MINUTE_MS);
  const ready = load.state === "ready" ? load : null;
  // The load object is new each render; its arrays and sets are not, so they are what the memos follow.
  const fires = ready?.fires, least = ready?.minDetections ?? 1, matched = ready?.matched;
  const shown = useMemo(() => (fires ? fires.filter((f) => f.detections >= least && fireShownAt(f, minute * MINUTE_MS)) : []),
    [fires, least, minute]);
  const strongest = useMemo(() => (matched ? shown.filter((f) => !matched.has(f.id)).slice(0, LISTED) : []), [matched, shown]);
  return (
    <section aria-labelledby="events-fires">
      <div className="event-group-head">
        <span className="event-glyph glyph-detection" style={{ color: FAMILY_INK.detection }} aria-hidden="true" />
        <h3 id="events-fires" className="drawer-h">Fire detections <span className="event-count">{shown.length.toLocaleString("en-GB")}</span></h3>
        <input type="checkbox" className="switch" checked={on} aria-label="Show fire detections on the globe" onChange={(e) => onSwitch(e.target.checked)} />
      </div>
      <p className="drawer-note">
        Hot pixels NASA&rsquo;s VIIRS and MODIS saw in the last 24 hours, joined into fires where they touch, from the site&rsquo;s
        scheduled job. A dot&rsquo;s size is the fire&rsquo;s strength.
      </p>
      <p className="drawer-note" role="status">{on ? statusText(load, shown.length, at, now) : ""}</p>
      {on && load.state === "failed" && <div className="card-actions"><button type="button" className="tile-button" onClick={onRetry}>Try again</button></div>}
      {on && strongest.length > 0 && (
        <details className="event-rows">
          <summary>List the {strongest.length} strongest with no wildfire above</summary>
          <ul className="sat-list">
            {strongest.map((f) => (
              <li key={f.id}>
                <button type="button" className={selected === f.id ? "sat-row selected" : "sat-row"} aria-current={selected === f.id || undefined} onClick={() => onSelect(f)}>
                  <span className="event-glyph glyph-detection" style={{ color: FAMILY_INK.detection }} aria-hidden="true" />
                  <span className="sat-name">{nameOf(f)}</span>
                  <span className="sat-kind">{f.detections.toLocaleString("en-GB")} detections</span>
                  <span className="sat-status tone-muted">{mw(f.frpMax)}</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
