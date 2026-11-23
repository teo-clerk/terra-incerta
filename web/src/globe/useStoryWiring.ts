// How the globe page starts and ends a story (fusion phase 6), moved out of GlobeView.tsx (phase 7, stage 0): today's
// wildfire or storm from the invitation, one orbit from a satellite's card, a story from the address (useStoryLink.ts),
// the story's own yes to its 10 m chapter, and its end, which gives back what the visitor had (useStory.ts).

import { JulianDate } from "@cesium/core";
import type { CesiumWidget } from "@cesium/engine";
import { useCallback, useEffect, useMemo, type MutableRefObject } from "react";
import type { EarthEvent } from "../events/types";
import type { Departure } from "../fieldguide/departures";
import type { Place } from "../place/PlaceFinder";
import type { Tracked } from "../satellites/orbit";
import type { SatelliteSubject, StorySubject } from "../stories/handle";
import type { Story } from "./story";
import type { Fleet } from "./useFleet";
import type { Telling } from "./useStory";
import { useStoryLink, type StoryLinkView } from "./useStoryLink";

interface Deps {
  viewer: CesiumWidget | null;
  telling: Telling;
  /** The layers' registry is in, so a story's layers can be drawn. */
  layersReady: boolean;
  hasCard: boolean;
  drawerOpen: boolean;
  /** A card is asked for (its subject may still be loading). */
  selecting: boolean;
  events: readonly EarthEvent[];
  recentStatus: "loading" | "ready" | "error";
  elementsStatus: "loading" | "ready" | "error";
  fleet: Fleet;
  place: Place;
  rows: readonly Departure[];
  /** Stops whatever moves the camera (a flight, riding along, following) and the first visit's hint. */
  stopCamera: () => void;
  /** A card's yes still waiting for its pictures flies the camera there; a story's does not. */
  flyWhenFound: MutableRefObject<boolean>;
  closeCard: () => void;
  closeDrawer: () => void;
  focusGlobe: () => void;
  askScene: () => void;
}

export interface StoryWiring {
  startStory: (subject: StorySubject) => void;
  playStory: (s: Story) => void;
  rideOrbit: (t: Tracked) => void;
  link: StoryLinkView;
  storyAsk: () => void;
  endStory: () => void;
  endRemedy: { label: string; run: () => void; sentence: string };
}

export function useStoryWiring(d: Deps): StoryWiring {
  const { viewer, telling, events, fleet, place, rows, flyWhenFound, focusGlobe } = d;
  const storyOn = telling.subject !== null;

  // A story starts: whatever moves the camera now stops, so it is not fought.
  const startStory = (subject: StorySubject) => {
    if (!viewer) return;
    d.stopCamera();
    viewer.camera.cancelFlight();
    // A card's yes still waiting for its pictures must not fly the camera off in the middle of the story.
    flyWhenFound.current = false;
    telling.begin(subject);
  };
  // "Play the story": today's wildfire or storm told in chapters. The story was latched when the feeds settled; a
  // refresh since may carry a newer report of the same event.
  const playStory = (s: Story) => {
    if (s.kind !== "event") return;
    const event = events.find((e) => e.id === s.event.id) ?? s.event;
    if (event.kind === "fire" || event.kind === "storm") startStory({ kind: event.kind === "storm" ? "storm" : "wildfire", event });
  };
  // "Ride one orbit", from the satellite's card: the card and any drawer close (either open ends a story), and the
  // card's place and row go with it, so the story's pass is the card's.
  const clockAt = () => (viewer ? JulianDate.toDate(viewer.clock.currentTime) : new Date());
  const satelliteSubject = (t: Tracked): SatelliteSubject => ({ kind: "satellite", satellite: t, startMs: clockAt().getTime(),
    place: { lat: place.lat, lon: place.lon, name: place.mine ? "your location" : place.name }, row: rows.find((r) => r.key === String(t.record.norad)) ?? null });
  const rideOrbit = (t: Tracked) => {
    if (!viewer) return;
    d.closeCard();
    d.closeDrawer();
    startStory(satelliteSubject(t));
  };
  // A story in the address (storyLink.ts): played once its data is in, named in the address while it plays.
  const link = useStoryLink({ subject: telling.subject, canStart: !!viewer && d.layersReady, quiet: d.hasCard || d.drawerOpen, selecting: d.selecting,
    events, eventsReady: d.recentStatus === "ready", eventsFailed: d.recentStatus === "error",
    satellitesReady: d.elementsStatus !== "loading", satellitesFailed: d.elementsStatus === "error", clockAt, satelliteSubject, start: startStory,
    makeWay: () => { d.closeCard(); d.closeDrawer(); telling.end(); }, say: telling.setStatus,
    satellite: (n) => ({ t: fleet.tracked.find((x) => x.record.norad === n) ?? null, name: fleet.find(n)?.name ?? null }) });
  // The story's own yes is the card's, without the card's first flight: the chapter has its own camera.
  const storyAsk = () => { flyWhenFound.current = false; d.askScene(); };
  const { end: endTelling } = telling;
  const endStory = useCallback(() => { endTelling(); focusGlobe(); }, [endTelling, focusGlobe]);
  // A card or a drawer opened while a story plays ends it: the visitor has taken over. What they had comes back.
  const takenOver = d.hasCard || d.drawerOpen;
  useEffect(() => { if (storyOn && takenOver) endTelling(); }, [storyOn, takenOver, endTelling]);
  // A story whose player stopped (its chunk failed, or it threw) is ended from its message: the clock and the layers
  // come back. Reloading the page fetches the player afresh.
  const endRemedy = useMemo(() => ({ label: "End the story", run: endStory,
    sentence: "ending it gives back the clock and the layers you had, and reloading the page fetches it afresh" }), [endStory]);
  return { startStory, playStory, rideOrbit, link, storyAsk, endStory, endRemedy };
}
