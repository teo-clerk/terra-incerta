// The cyclones' section of the Events drawer (fusion phase 4, stages 4 and 5): a switch, the files' state in one status
// line, and the cyclones no EONET storm matches as buttons (the matched ones are inside their storm's card).

import { FAMILY_INK } from "../globe/ink";
import { ageSentence } from "../feeds/state";
import { formatDate } from "../lib/format";
import { cycloneShownAt, displayName, windWords, type Cyclone, type CycloneSource } from "./cyclone";

export type CycloneLoad =
  | { state: "off" }
  | { state: "loading" }
  | { state: "failed"; message: string }
  | { state: "ready"; cyclones: readonly Cyclone[]; trueAt: Readonly<Partial<Record<CycloneSource, Date>>>;
      partial: Readonly<Partial<Record<CycloneSource, readonly string[]>>>; matched: ReadonlySet<string>; missing: readonly string[] };

type Props = {
  on: boolean;
  load: CycloneLoad;
  at: Date;
  now: Date;
  selected: string | null;
  onSwitch: (on: boolean) => void;
  onRetry: () => void;
  onSelect: (c: Cyclone) => void;
};

function statusText(load: CycloneLoad, shown: number, now: Date): string {
  if (load.state === "loading") return "Loading the cyclone forecasts from this site…";
  if (load.state === "failed") return `The cyclone forecasts did not load (${load.message}).`;
  if (load.state === "off") return "";
  const files = (Object.entries(load.trueAt) as [CycloneSource, Date][]).map(([s, t]) => `${s} ${ageSentence(t, now)}`).join("; ");
  const missing = load.missing.length ? ` Not loaded: ${load.missing.join(", ")}.` : "";
  const incomplete = (Object.entries(load.partial) as [CycloneSource, readonly string[]][]).filter(([, p]) => p.length > 0)
    .map(([s, p]) => ` Missing from ${s}'s file: ${p.join("; ")}.`).join("");
  const nhcAt = load.trueAt.NHC;
  // Only a complete NHC file may say the ocean is quiet: one that lost a storm or a layer says what it lost instead.
  const nhcQuiet = nhcAt && (load.partial.NHC ?? []).length === 0 && !load.cyclones.some((c) => c.source === "NHC")
    ? ` No active cyclone in the Atlantic or the eastern and central Pacific, as of ${nhcAt.toISOString().slice(11, 16)} UTC on ${formatDate(nhcAt)} (NHC).` : "";
  if (shown === 0) return `No cyclone at the clock's time (${files}).${nhcQuiet}${incomplete}${missing}`;
  return `${shown} at the clock's time, ${load.matched.size} of them storms listed above (${files}).${nhcQuiet}${incomplete}${missing}`;
}

export function CycloneList({ on, load, at, now, selected, onSwitch, onRetry, onSelect }: Props) {
  const ms = at.getTime();
  const ready = load.state === "ready" ? load : null;
  const shown = ready ? ready.cyclones.filter((c) => cycloneShownAt(c, ms, ready.trueAt[c.source]?.getTime() ?? ms)) : [];
  const own = ready ? shown.filter((c) => !ready.matched.has(c.id)) : [];
  return (
    <section aria-labelledby="events-cyclones">
      <div className="event-group-head">
        <span className="event-glyph glyph-cyclone" style={{ color: FAMILY_INK.cyclone }} aria-hidden="true" />
        <h3 id="events-cyclones" className="drawer-h">Cyclone forecasts <span className="event-count">{shown.length}</span></h3>
        <input type="checkbox" className="switch" checked={on} aria-label="Show cyclone forecasts on the globe" onChange={(e) => onSwitch(e.target.checked)} />
      </div>
      <p className="drawer-note">
        Tracks, forecasts and cones of tropical cyclones: NOAA&rsquo;s National Hurricane Center for the Atlantic and the eastern and
        central Pacific, GDACS for the rest of the world (once a day), from the site&rsquo;s scheduled jobs. A forecast on a storm
        listed above is drawn from its mark and told in its card.
      </p>
      <p className="drawer-note" role="status">{on ? statusText(load, shown.length, now) : ""}</p>
      {on && load.state === "failed" && <div className="card-actions"><button type="button" className="tile-button" onClick={onRetry}>Try again</button></div>}
      {on && own.length > 0 && (
        <ul className="sat-list">
          {own.map((c) => (
            <li key={c.id}>
              <button type="button" className={selected === c.id ? "sat-row selected" : "sat-row"} aria-current={selected === c.id || undefined} onClick={() => onSelect(c)}>
                <span className="event-glyph glyph-cyclone" style={{ color: FAMILY_INK.cyclone }} aria-hidden="true" />
                <span className="sat-name">{displayName(c)}</span>
                <span className="sat-kind">{c.max_wind_kmh ? windWords(c.max_wind_kmh) : c.source}</span>
                <span className="sat-status tone-muted">{c.source}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
