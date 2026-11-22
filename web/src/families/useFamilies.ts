// The phase 4 families on the globe page, gathered (fusion phase 4): launches, mapped perimeters, FIRMS's fires and cyclone forecasts. GlobeView
// asks this one hook for the Events drawer's extra sections, the card of a selected family record, the layers the
// click test asks, where a linked record is, and the evidence a matched event's card gains.

import { createElement, Fragment, useCallback, useMemo, type ReactNode } from "react";
import type { CesiumWidget } from "@cesium/engine";
import type { EarthEvent } from "../events/types";
import { useCyclones, type CyclonesView } from "../cyclones/useCyclones";
import { useFires } from "../fires/useFires";
import { usePerimeters } from "../fires/usePerimeters";
import type { Nearable, ScreenPoint } from "../globe/picking";
import type { Drawer } from "../globe/reveal";
import type { FamilyName, Selection } from "../globe/selection";
import type { Family as StoryFamily } from "../stories/format";
import type { FiresView } from "../fires/useFires";
import type { FamilySpan } from "../feeds/spans";
import { useLaunches } from "../launches/useLaunches";

export interface FamiliesView {
  drawer: ReactNode;
  card: ReactNode | null;
  layers: readonly Nearable[];
  /** Opens the family record a click landed on; false if the hit is not a family's. */
  openHit: (hit: ScreenPoint) => boolean;
  /** A record's place: undefined until its file has answered (or while it has failed), null if the file lacks it. */
  placeOf: (family: FamilyName, id: string) => { lat: number; lon: number } | null | undefined;
  evidenceFor: (event: EarthEvent, measured: { burnedKm2: number; boxKm2: number } | null) => ReactNode;
  /** The spans of time the loaded families have data for (the clock's popover says which have nothing then). */
  spans: readonly FamilySpan[];
  /** The fire detections for a story's builder (stories/wildfireStory.ts). */
  storyFires: FiresView["storyFires"];
  /** The storms for a story's builder (stories/stormStory.ts). */
  storyCyclones: CyclonesView["storyCyclones"];
}

type Options = {
  drawer: Drawer | null;
  /** The event marks are revealed (globe/reveal.ts); every family follows them. */
  visible: boolean;
  current: Selection | null;
  events: readonly EarthEvent[];
  /** The open event's card, if any. */
  openEvent: EarthEvent | null;
  at: Date;
  now: Date;
  open: (family: FamilyName, id: string, place: { lat: number; lon: number }) => void;
  /** Opens the point card at a place (a fire's "See the newest picture here"). */
  openGround: (lat: number, lon: number) => void;
  /** A place's name in words, as the point card gives it. */
  nameOf: (lat: number, lon: number) => string;
  onBack: (() => void) | null;
  onClose: () => void;
  /** A story's families: the files it may tell of (fetched), and the ones its chapter shows (drawn over the visitor's
   * switches). Only the fire detections take part so far (phase 6, stage 1). */
  story: { wants: readonly StoryFamily[]; shows: readonly StoryFamily[] };
};

const selectedOf = (current: Selection | null, family: FamilyName) => (current?.kind === "family" && current.family === family ? current.id : null);

export function useFamilies(viewer: CesiumWidget | null, o: Options): FamiliesView {
  const { drawer, visible, current, events, openEvent, at, now, open, openGround, nameOf, onBack, onClose, story } = o;
  const drawerOpen = drawer === "events";
  const common = { drawerOpen, visible, at, now, onBack, onClose };
  const launches = useLaunches(viewer, { ...common, selected: selectedOf(current, "launch"), onOpen: useCallback((l) => open("launch", l.id, l), [open]) });
  const perimeters = usePerimeters(viewer, {
    ...common, selected: selectedOf(current, "perimeter"), wildfireOpen: openEvent?.kind === "fire", events,
    onOpen: useCallback((p) => open("perimeter", p.id, p), [open]),
  });
  const fires = useFires(viewer, {
    ...common, selected: selectedOf(current, "fire"), wildfireOpen: openEvent?.kind === "fire", events, nameOf, onGround: openGround,
    storyWants: story.wants.includes("fires"), storyShows: story.shows.includes("fires"),
    onOpen: useCallback((f) => open("fire", f.id, f), [open]),
  });
  const cyclones = useCyclones(viewer, {
    ...common, selected: selectedOf(current, "cyclone"), stormOpen: openEvent?.kind === "storm", events,
    storyWants: story.wants.includes("cyclones"), storyShows: story.shows.includes("cyclones"),
    onOpen: useCallback((c) => open("cyclone", c.id, c.track.at(-1) ?? c), [open]),
  });
  const layers = useMemo(() => [...launches.layers, ...perimeters.layers, ...fires.layers, ...cyclones.layers],
    [launches.layers, perimeters.layers, fires.layers, cyclones.layers]);
  const { openHit: openLaunch, launchOf } = launches;
  const { openHit: openPerimeter, perimeterOf, evidenceFor: perimeterEvidence } = perimeters;
  const { openHit: openFire, fireOf, evidenceFor: fireEvidence } = fires;
  const { openHit: openCyclone, cycloneOf, evidenceFor: cycloneEvidence } = cyclones;
  const openHit = useCallback((hit: ScreenPoint) => {
    if (hit.kind === "launch") { openLaunch(hit.id); return true; }
    if (hit.kind === "perimeter") { openPerimeter(hit.id); return true; }
    if (hit.kind === "fire") { openFire(hit.id); return true; }
    if (hit.kind === "cyclone") { openCyclone(hit.id); return true; }
    return false;
  }, [openLaunch, openPerimeter, openFire, openCyclone]);
  const placeOf = useCallback((family: FamilyName, id: string) => {
    if (family === "launch") return launchOf(id);
    if (family === "perimeter") return perimeterOf(id);
    if (family === "fire") return fireOf(id);
    const c = cycloneOf(id);
    return c ? c.track.at(-1) ?? c : c;
  }, [launchOf, perimeterOf, fireOf, cycloneOf]);
  const evidenceFor = useCallback((event: EarthEvent, measured: { burnedKm2: number; boxKm2: number } | null) =>
    createElement(Fragment, null, perimeterEvidence(event.id, measured), fireEvidence(event.id), cycloneEvidence(event.id)),
  [perimeterEvidence, fireEvidence, cycloneEvidence]);
  const sections = createElement(Fragment, null, launches.drawer, perimeters.drawer, fires.drawer, cyclones.drawer);
  const cards = { launch: launches.card, perimeter: perimeters.card, fire: fires.card, cyclone: cyclones.card };
  const card = current?.kind === "family" ? cards[current.family] : null;
  const spans = useMemo(() => [launches.span, perimeters.span, fires.span, cyclones.span].filter((s): s is FamilySpan => s !== null),
    [launches.span, perimeters.span, fires.span, cyclones.span]);
  return { drawer: sections, card, layers, openHit, placeOf, evidenceFor, spans, storyFires: fires.storyFires, storyCyclones: cyclones.storyCyclones };
}
