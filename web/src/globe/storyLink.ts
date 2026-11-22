// A story in the address (fusion phase 6, stage 5): #/?story=wildfire:eonet-EONET_9100, #/?story=storm:eonet-…, or
// #/?story=satellite:60989. While a story plays the address names it, so copying the address shares the story; a link
// plays it once what it is told from has loaded, and says so when its subject is gone. Anything malformed is ignored,
// never guessed at, as the cards' links are (selection.ts).

import { EVENT_ID } from "../events/types";
import type { StorySubject } from "../stories/handle";

export type StoryLink = { kind: "wildfire" | "storm"; eventId: string } | { kind: "satellite"; norad: number };

const NORAD = /^\d{1,7}$/;

export function parseStoryLink(hash: string): StoryLink | null {
  const [route, query = ""] = hash.split("?", 2);
  if (route !== "#/" && route !== "#" && route !== "") return null;
  const value = new URLSearchParams(query).get("story");
  const colon = value?.indexOf(":") ?? -1;
  if (!value || colon < 0) return null;
  const kind = value.slice(0, colon), id = value.slice(colon + 1);
  if ((kind === "wildfire" || kind === "storm") && EVENT_ID.test(id)) return { kind, eventId: id };
  if (kind === "satellite" && NORAD.test(id)) return { kind, norad: Number(id) };
  return null;
}

/** The address that plays a story again. Its colon is left as written: an address is read by people too. */
export function storyLinkOf(s: StorySubject): string {
  const value = s.kind === "satellite" ? `satellite:${s.satellite.record.norad}` : `${s.kind}:${s.event.id}`;
  return `#/?story=${encodeURIComponent(value).replace("%3A", ":")}`;
}

/** What is known of a linked story's subject when it cannot be told. */
export interface GoneDetail {
  /** The satellite's name, when this page knows it. */
  name?: string | null;
  /** The event is listed, but it is not a wildfire or a storm. */
  listed?: boolean;
  /** The satellites' file did not load. */
  satellitesFailed?: boolean;
}

/** Why a linked story cannot be told. */
export function goneText(link: StoryLink, d: GoneDetail = {}): string {
  const lead = "This link's story can't be told:";
  if (link.kind === "satellite") {
    if (d.satellitesFailed) return `${lead} the satellites' orbit data did not load.`;
    return d.name ? `${lead} ${d.name} is not imaging, or its orbit data is too old to draw it at the clock's time.`
      : `${lead} this page does not know the satellite it was about (NORAD ${link.norad}).`;
  }
  const id = link.eventId.replace(/^eonet-/, "");
  return d.listed ? `${lead} the event it was about (${id}) is not a wildfire or a storm.`
    : `${lead} NASA's event tracker no longer lists the ${link.kind} it was about (${id}).`;
}

/** Said while a linked wildfire's or storm's story waits for NASA's events, which did not answer. */
export const WAITING_TEXT = "This link's story waits for NASA's event tracker, which did not answer: it plays once the events load.";
