// "All satellites" in the Satellites tab: a switch per class of CelesTrak's catalogue, each with its ink, its count and
// how many are too old to draw at the clock's time. All are off at first, and nothing is fetched until one is switched
// on; then the file's state is said (coarsely, live) and its age (not live), and a search finds any object by name or
// number: the keyboard's way to an object's card. Starlink is not offered: its eleven thousand points failed the frame
// gate (docs/plans/2026-11-fusion-phase3.md, stage 2 as built), so the page says so instead.

import { useId, useMemo, useRef, useState } from "react";
import { ageSentence, feedState } from "../feeds/state";
import { CATALOGUE_INK } from "../globe/ink";
import { CLASS_NAMES, CLASS_ORDER } from "./classes";
import type { FeedName } from "./decode";
import { findObjects } from "./find";
import { hiddenSentence, STARLINK_NAME, tallies, type CatalogueKey, type Tally } from "./tally";
import type { CatalogueView, FeedLoad } from "./useCatalogue";

type Props = { view: CatalogueView; at: Date; now: Date; onOpen: (feed: FeedName, norad: number) => void };

/** The feeds job runs every three hours (.github/workflows/feeds.yml). */
const FEED_EVERY_MS = 3 * 3_600_000;
const MINUTE_MS = 60_000;
const MAX_FOUND = 12;

/** What the live region says: the file's state only, so it speaks when that changes and not as minutes pass. */
const STATUS: Record<FeedLoad["state"], string> = {
  off: "Fetched from this site when a class is switched on.",
  loading: "Loading the catalogue…",
  ready: "The catalogue is loaded.",
  failed: "The catalogue could not be loaded.",
};

function ageLine(load: FeedLoad, now: Date): string | null {
  if (load.state !== "ready") return null;
  const { loaded } = load;
  const state = feedState({ trueAt: loaded.trueAt, partial: loaded.partial }, now, { everyMs: FEED_EVERY_MS });
  const parts = [`Elements ${ageSentence(loaded.trueAt, now)}`];
  if (state === "stale") parts.push("older than this site's three-hourly refresh");
  if (loaded.partial.length > 0) parts.push(`kept from an older fetch: ${loaded.partial.join(", ")}`);
  if (loaded.unusable > 0) parts.push(`${loaded.unusable} left out, as SGP4 could not use their elements`);
  return `${parts.join("; ")}.`;
}

function Row({ k, tally, on, onToggle }: { k: CatalogueKey; tally: Tally | undefined; on: boolean; onToggle: (k: CatalogueKey, on: boolean) => void }) {
  const name = k === "starlink" ? STARLINK_NAME : CLASS_NAMES[k];
  const hidden = on && tally ? hiddenSentence(tally) : null;
  const id = `catalogue-${k}`;
  return (
    <li className="class-row">
      <span className="class-dot" style={{ background: CATALOGUE_INK[k] }} aria-hidden="true" />
      <label htmlFor={id} className="class-name">
        {name}
        {tally ? <span className="event-count">{tally.total.toLocaleString("en-GB")}<span className="visually-hidden"> satellites</span></span> : null}
      </label>
      <input id={id} type="checkbox" className="switch" checked={on} aria-describedby={hidden ? `${id}-hidden` : undefined}
        onChange={(e) => onToggle(k, e.target.checked)} />
      {hidden && <p id={`${id}-hidden`} className="drawer-note class-hidden">{hidden}</p>}
    </li>
  );
}

function Finder({ view, onOpen }: { view: CatalogueView; onOpen: Props["onOpen"] }) {
  const [query, setQuery] = useState("");
  const inputId = useId();
  const objects = view.feeds.catalogue.state === "ready" ? view.feeds.catalogue.loaded.objects : null;
  const found = useMemo(() => (objects ? findObjects(objects, query, MAX_FOUND) : []), [objects, query]);
  if (!objects) return null;
  const said = query.trim() === "" ? "" : found.length === 0 ? "None found." : `${found.length === MAX_FOUND ? `The first ${MAX_FOUND}` : found.length} found.`;
  return (
    <div className="object-finder">
      <label htmlFor={inputId} className="drawer-note">Find one by name or catalogue number, whichever classes are on</label>
      <input id={inputId} type="search" className="finder-input" value={query} placeholder="e.g. ISS, NOAA 20, 25544" autoComplete="off"
        onChange={(e) => setQuery(e.target.value)} />
      <p className="visually-hidden" role="status">{said}</p>
      {found.length > 0 && (
        <ul className="sat-list finder-list" role="list" aria-label="Found">
          {found.map((o) => (
            <li key={o.norad}>
              <button type="button" className="sat-row finder-row" onClick={() => onOpen("catalogue", o.norad)}>
                <span className="sat-glyph" style={{ background: o.cls ? CATALOGUE_INK[o.cls] : undefined }} aria-hidden="true" />
                <span className="sat-name">{o.name}</span>
                <span className="sat-kind">{o.cls === "starlink" ? STARLINK_NAME : o.cls ? CLASS_NAMES[o.cls] : "Catalogue"} · NORAD {o.norad}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CatalogueSwitches({ view, at, now, onOpen }: Props) {
  const { feeds, shown, toggle, retry } = view;
  const status = useRef<HTMLParagraphElement>(null);
  const minute = Math.floor(at.getTime() / MINUTE_MS);
  const catalogueObjects = feeds.catalogue.state === "ready" ? feeds.catalogue.loaded.objects : null;
  // Counted again each minute of the clock's time, as the globe judges ages at the clock's time.
  const counts = useMemo(() => (catalogueObjects ? tallies(catalogueObjects, minute * MINUTE_MS) : {}), [catalogueObjects, minute]);
  const age = ageLine(feeds.catalogue, now);
  const tryAgain = () => {
    retry("catalogue");
    // The button goes once pressed: the focus goes to what it changed, the state.
    status.current?.focus();
  };
  return (
    <section aria-labelledby="sat-list-all">
      <h3 id="sat-list-all" className="drawer-h">All satellites</h3>
      <p className="drawer-note">
        About 1,300 more from CelesTrak's public catalogue, by class. Their position error is not measured, so they fade as
        their elements age and are not drawn more than 14 days from the clock's time.
      </p>
      <p ref={status} className="drawer-note" role="status" tabIndex={-1}>{STATUS[feeds.catalogue.state]}</p>
      {age && <p className="drawer-note">{age}</p>}
      {feeds.catalogue.state === "failed" && <button type="button" className="link-button" onClick={tryAgain}>Try again</button>}
      <ul className="class-list" role="list" aria-label="Catalogue classes">
        {CLASS_ORDER.map((k) => <Row key={k} k={k} tally={counts[k]} on={shown.has(k)} onToggle={toggle} />)}
      </ul>
      <p className="drawer-note">
        From beyond 60,000 km, the navigation satellites&rsquo; orbits and the geostationary belt are drawn; any object you
        open shows its own.
      </p>
      <Finder view={view} onOpen={onOpen} />
      <p className="drawer-note">
        {STARLINK_NAME}&rsquo;s 11,000 satellites are left out: drawn here they made the globe miss one frame in ten.
      </p>
    </section>
  );
}
