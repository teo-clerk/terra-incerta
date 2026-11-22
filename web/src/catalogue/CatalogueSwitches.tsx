// "All satellites" in the Satellites tab: a switch per class of CelesTrak's catalogue, each with its ink, its count and
// how many are too old to draw at the clock's time. All are off at first, and nothing is fetched until one is switched
// on; then the file's age and state are said, live. Starlink is not offered: its eleven thousand points failed the
// frame gate (docs/plans/2026-11-fusion-phase3.md, stage 2 as built), so the page says so instead.

import { useMemo } from "react";
import { ageSentence, feedState } from "../feeds/state";
import { CATALOGUE_INK } from "../globe/ink";
import type { FeedName } from "./decode";
import { CLASS_NAMES, CLASS_ORDER } from "./classes";
import { hiddenSentence, STARLINK_NAME, tallies, type CatalogueKey, type Tally } from "./tally";
import type { CatalogueView, FeedLoad } from "./useCatalogue";

type Props = { view: CatalogueView; at: Date; now: Date };

/** The feeds job runs every three hours (.github/workflows/feeds.yml). */
const FEED_EVERY_MS = 3 * 3_600_000;
const HOUR_MS = 3_600_000;

const FEED_WORD: Record<FeedName, string> = { catalogue: "The catalogue", starlink: "Starlink's file" };

function feedLine(feed: FeedName, load: FeedLoad, now: Date): string {
  if (load.state === "off") return "Fetched from this site when a class is switched on.";
  if (load.state === "loading") return `Loading ${FEED_WORD[feed].toLowerCase()}…`;
  if (load.state === "failed") return `${FEED_WORD[feed]} could not be loaded.`;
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
      <label htmlFor={id} className="class-name">{name}{tally ? <span className="event-count">{tally.total.toLocaleString("en-GB")}</span> : null}</label>
      <input id={id} type="checkbox" className="switch" checked={on} aria-describedby={hidden ? `${id}-hidden` : undefined}
        onChange={(e) => onToggle(k, e.target.checked)} />
      {hidden && <p id={`${id}-hidden`} className="drawer-note class-hidden">{hidden}</p>}
    </li>
  );
}

export function CatalogueSwitches({ view, at, now }: Props) {
  const { feeds, shown, toggle, retry } = view;
  const hour = Math.floor(at.getTime() / HOUR_MS);
  const catalogueObjects = feeds.catalogue.state === "ready" ? feeds.catalogue.loaded.objects : null;
  // Counted again once an hour of the clock's time: ages fade over days.
  const counts = useMemo(() => (catalogueObjects ? tallies(catalogueObjects, hour * HOUR_MS) : {}), [catalogueObjects, hour]);
  return (
    <section aria-labelledby="sat-list-all">
      <h3 id="sat-list-all" className="drawer-h">All satellites</h3>
      <p className="drawer-note">
        About 1,300 more from CelesTrak's public catalogue, by class. Their position error is not measured, so they fade as
        their elements age and are not drawn more than 14 days from the clock's time.
      </p>
      <p className="drawer-note" role="status">
        {feedLine("catalogue", feeds.catalogue, now)}{" "}
        {feeds.catalogue.state === "failed" && <button type="button" className="link-button" onClick={() => retry("catalogue")}>Try again</button>}
      </p>
      <ul className="class-list" aria-label="Catalogue classes">
        {CLASS_ORDER.map((k) => <Row key={k} k={k} tally={counts[k]} on={shown.has(k)} onToggle={toggle} />)}
      </ul>
      <p className="drawer-note">
        {STARLINK_NAME}&rsquo;s 11,000 satellites are left out: drawn here they made the globe miss one frame in ten.
      </p>
    </section>
  );
}
