// A story link (storyLink.ts) played once what it is told from has loaded: NASA's recent events for a wildfire or a
// storm (while that feed has failed the link waits, and says so), the satellites' file for a satellite. A link pasted
// into an open page is the visitor's request: the card, the drawer and any story playing make way for it. A link still
// waiting when the visitor opens a card or a drawer, or starts a story, is dropped: their act wins. While a story plays
// with no card asked for, the address names it; when it ends the address is the page's own again. A subject that is
// gone is said in words, where a story would play, and in the page's live region.

import { useCallback, useEffect, useRef, useState } from "react";
import type { EarthEvent } from "../events/types";
import { gate, type Tracked } from "../satellites/orbit";
import type { SatelliteSubject, StorySubject } from "../stories/handle";
import { goneText, parseStoryLink, storyLinkOf, WAITING_TEXT, type StoryLink } from "./storyLink";

/** Whether a satellite can be ridden round an orbit at a moment: it images, it has a strip, and it is drawn then. */
export const canRideOrbit = (t: Tracked, at: Date): boolean => t.record.swath.kind !== "track" && gate(t, at).draw;

interface Deps {
  subject: StorySubject | null;
  /** The globe and its layers are up, so a story can start. */
  canStart: boolean;
  /** A card or a drawer is open. */
  quiet: boolean;
  /** A card is asked for (its subject may still be loading): its address is the card's. */
  selecting: boolean;
  events: readonly EarthEvent[];
  eventsReady: boolean;
  eventsFailed: boolean;
  satellitesReady: boolean;
  satellitesFailed: boolean;
  satellite: (norad: number) => { t: Tracked | null; name: string | null };
  clockAt: () => Date;
  satelliteSubject: (t: Tracked) => SatelliteSubject;
  start: (subject: StorySubject) => void;
  /** Makes way for a pasted link: closes the card and the drawer, and ends a story playing. */
  makeWay: () => void;
  /** Says words in the page's live region. */
  say: (text: string) => void;
}

export interface StoryLinkView {
  /** A linked story still waiting for its data. */
  pending: boolean;
  /** Words about a linked story that cannot be told, or is waiting; null when there are none, or something covers them. */
  gone: string | null;
  dismiss: () => void;
}

export function useStoryLink(d: Deps): StoryLinkView {
  const [pending, setPending] = useState<StoryLink | null>(() => (typeof window === "undefined" ? null : parseStoryLink(window.location.hash)));
  const [gone, setGone] = useState<string | null>(null);
  const { subject, canStart, quiet, selecting, events, eventsReady, eventsFailed, satellitesReady, satellitesFailed, satellite, clockAt,
    satelliteSubject, start, makeWay, say } = d;

  // The latest ``makeWay``, for the address listener that is added once.
  const makeWayRef = useRef(makeWay);
  useEffect(() => { makeWayRef.current = makeWay; });
  useEffect(() => {
    const onHash = () => {
      const link = parseStoryLink(window.location.hash);
      if (!link) return;
      makeWayRef.current();
      setPending(link);
      setGone(null);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // The visitor's own act wins over a link still waiting, and covers words already said.
  useEffect(() => {
    if (!quiet && !subject) return;
    setPending(null);
    setGone(null);
  }, [quiet, subject]);

  useEffect(() => {
    if (!pending || !canStart || quiet || subject) return;
    const tell = (text: string) => { setGone(text); say(text); };
    if (pending.kind === "satellite") {
      if (!satellitesReady) return;
      const { t, name } = satellite(pending.norad);
      setPending(null);
      if (t && canRideOrbit(t, clockAt())) start(satelliteSubject(t));
      else tell(goneText(pending, { name, satellitesFailed }));
      return;
    }
    if (eventsFailed) { if (gone !== WAITING_TEXT) tell(WAITING_TEXT); return; }
    if (!eventsReady) return;
    const event = events.find((e) => e.id === pending.eventId);
    setPending(null);
    setGone(null);
    if (event && (event.kind === "fire" || event.kind === "storm")) start({ kind: event.kind === "storm" ? "storm" : "wildfire", event });
    else tell(goneText(pending, { listed: !!event }));
  }, [pending, canStart, quiet, subject, satellitesReady, satellitesFailed, eventsReady, eventsFailed, events, gone, satellite, clockAt,
    satelliteSubject, start, say]);

  // While a story plays and no card is asked for, the address names it: written again if something else (a card link
  // whose subject was not found) put the page's own address back. Every render, as it is one comparison.
  const link = subject ? storyLinkOf(subject) : null;
  useEffect(() => {
    if (link) {
      if (!selecting && window.location.hash !== link) window.history.replaceState(null, "", link);
      return;
    }
    // Ended, or gone: the address is the page's own again (a card opened since has written its own already).
    if (!pending && parseStoryLink(window.location.hash)) window.history.replaceState(null, "", "#/");
  });

  const dismiss = useCallback(() => { setGone(null); setPending(null); }, []);
  return { pending: pending !== null, gone: quiet || subject ? null : gone, dismiss };
}
