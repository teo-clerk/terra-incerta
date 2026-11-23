// The ships' chunk (fusion phase 7, stage 1), fetched the first time their switch is turned on: the layer, the feed as
// the browser runs it (fetch, the tab's visibility, timers), and the plate.

import { startShipFeed, type ShipFeedView } from "./feed";
import { fetchJson } from "./request";

export { addShips } from "./layer";
export { shipsSpan } from "./marks";
export { ShipsPlate } from "./ShipsPlate";

/** Starts asking Digitraffic from this browser; returns what stops it. */
export function startBrowserFeed(onView: (view: ShipFeedView) => void): () => void {
  return startShipFeed({
    fetchJson: (url, signal) => fetchJson(url, signal),
    schedule: (fn, ms) => { const id = window.setTimeout(fn, ms); return () => window.clearTimeout(id); },
    now: () => Date.now(),
    visible: () => document.visibilityState === "visible",
    onVisibility: (cb) => { document.addEventListener("visibilitychange", cb); return () => document.removeEventListener("visibilitychange", cb); },
    onView,
  });
}
