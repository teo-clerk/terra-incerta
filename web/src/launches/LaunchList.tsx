// The launches' section of the Events drawer (fusion phase 4, stage 1): a switch, the file's state in words (loading,
// failed with a retry, or how many and how old), and the launches the globe draws at the clock's time as buttons,
// the keyboard path to every pad. Kept mounted while the drawer is, so its status is announced as it changes.

import { FAMILY_INK } from "../globe/ink";
import { ageSentence } from "../feeds/state";
import { formatDate } from "../lib/format";
import { launchShownAt, relativeWords, statusOf, type Launch } from "./launch";

export type LaunchLoad =
  | { state: "off" }
  | { state: "loading" }
  | { state: "failed"; message: string }
  | { state: "ready"; launches: readonly Launch[]; trueAt: Date; partial: readonly string[] };

type Props = {
  on: boolean;
  load: LaunchLoad;
  at: Date;
  now: Date;
  selected: string | null;
  onSwitch: (on: boolean) => void;
  onRetry: () => void;
  onSelect: (l: Launch) => void;
};

function statusText(load: LaunchLoad, shown: number, now: Date): string {
  if (load.state === "loading") return "Loading the launches from this site…";
  if (load.state === "failed") return `The launches did not load (${load.message}).`;
  if (load.state === "off") return "";
  const span = load.launches.length > 0 ? ` from ${formatDate(new Date(load.launches[0].netMs))} to ${formatDate(new Date(load.launches.at(-1)!.netMs))}` : "";
  return `${shown} ${shown === 1 ? "launch" : "launches"} at the clock's time, of ${load.launches.length} listed${span}; the file is ${ageSentence(load.trueAt, now)}.`;
}

export function LaunchList({ on, load, at, now, selected, onSwitch, onRetry, onSelect }: Props) {
  const ms = at.getTime();
  const shown = load.state === "ready" ? load.launches.filter((l) => launchShownAt(l, ms)) : [];
  return (
    <section aria-labelledby="events-launches">
      <div className="event-group-head">
        <span className="event-glyph glyph-launch" style={{ color: FAMILY_INK.launch }} aria-hidden="true" />
        <h3 id="events-launches" className="drawer-h">Launches <span className="event-count">{shown.length}</span></h3>
        <input type="checkbox" className="switch" checked={on} aria-label="Show launches on the globe" onChange={(e) => onSwitch(e.target.checked)} />
      </div>
      <p className="drawer-note">
        Rockets due to fly from a day before the clock&rsquo;s time to two weeks after it, and the last few flown, from Launch
        Library 2 by The Space Devs, fetched by the site&rsquo;s scheduled job (your browser asks only this site).
      </p>
      <p className="drawer-note" role="status">{on ? statusText(load, shown.length, now) : ""}</p>
      {on && load.state === "failed" && (
        <div className="card-actions"><button type="button" className="tile-button" onClick={onRetry}>Try again</button></div>
      )}
      {on && shown.length > 0 && (
        <ul className="sat-list">
          {shown.map((l) => {
            const status = statusOf(l);
            return (
              <li key={l.id}>
                <button type="button" className={selected === l.id ? "sat-row selected" : "sat-row"} aria-current={selected === l.id || undefined} onClick={() => onSelect(l)}>
                  <span className="event-glyph glyph-launch" style={{ color: FAMILY_INK.launch }} aria-hidden="true" />
                  <span className="sat-name">{l.name}</span>
                  <span className="sat-kind">{relativeWords(l, ms) ?? formatDate(new Date(l.netMs))}</span>
                  <span className={`sat-status tone-${status.tone}`}>{status.word}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
