// The ships' chunk (fusion phase 7, stage 1), fetched the first time their switch is turned on: the layer, the feed as
// the browser runs it (fetch, the tab's visibility, timers), and the plate.

import { startShipFeed, type ShipFeedView } from "./feed";

export { addShips } from "./layer";
export { shipsSpan } from "./marks";
export { ShipsPlate } from "./ShipsPlate";

/** Who is asking, as Digitraffic asks every client to say (requests without it are throttled): a generic name for
 * this page, which names neither the site nor anyone using it. */
export const DIGITRAFFIC_USER = "earth-globe-web";
/** An answer larger than this is not read (the whole Baltic is about a third of a megabyte). */
const MAX_ANSWER_BYTES = 8 * 1024 * 1024;

async function fetchJson(url: string, signal: AbortSignal): Promise<{ status: number; retryAfter: string | null; json: unknown }> {
  // Nothing of the visitor's goes with it: no cookies, no referrer, only who is asking.
  const response = await fetch(url, {
    signal, credentials: "omit", referrerPolicy: "no-referrer",
    headers: { Accept: "application/json", "Digitraffic-User": DIGITRAFFIC_USER },
  });
  const retryAfter = response.headers.get("Retry-After");
  if (response.status !== 200) return { status: response.status, retryAfter, json: null };
  const declared = Number(response.headers.get("Content-Length") ?? "0");
  if (declared > MAX_ANSWER_BYTES) throw new Error("Digitraffic's answer was too large to read");
  const text = await response.text();
  if (text.length > MAX_ANSWER_BYTES) throw new Error("Digitraffic's answer was too large to read");
  return { status: 200, retryAfter, json: JSON.parse(text) as unknown };
}

/** Starts asking Digitraffic from this browser; returns what stops it. */
export function startBrowserFeed(onView: (view: ShipFeedView) => void): () => void {
  return startShipFeed({
    fetchJson,
    schedule: (fn, ms) => { const id = window.setTimeout(fn, ms); return () => window.clearTimeout(id); },
    now: () => Date.now(),
    visible: () => document.visibilityState === "visible",
    onVisibility: (cb) => { document.addEventListener("visibilitychange", cb); return () => document.removeEventListener("visibilitychange", cb); },
    onView,
  });
}
