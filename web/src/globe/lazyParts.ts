// The globe page's parts that render only once asked for, each a chunk of its own, off the landing page's budget: the
// drawers' lists (phase 7, stage 0, as the Layers drawer was), the console's readout, the story player, and the cards
// (phase 7, stage 4: a satellite's, an event's, a point's and a catalogue object's).

import { lazy, useEffect, type ComponentType } from "react";
import type { Drawer } from "./reveal";
import type { TutorialProps } from "./Tutorial";

const loadLayers = () => import("./LayersDrawer");
const loadEvents = () => import("../events/EventList");
const loadSatellites = () => import("../fieldguide/SatelliteList");
const loadPlaces = () => import("../place/PlaceFinder");

export const LayersDrawer = lazy(loadLayers);
export const EventList = lazy(() => loadEvents().then((m) => ({ default: m.EventList })));
export const SatelliteList = lazy(() => loadSatellites().then((m) => ({ default: m.SatelliteList })));
export const PlaceFinder = lazy(() => loadPlaces().then((m) => ({ default: m.PlaceFinder })));
export const ConsoleHud = lazy(() => import("./ConsoleHud").then((m) => ({ default: m.ConsoleHud })));
/** The story player (stories/StoryPlayer.tsx): fetched when a story is first played. */
export const StoryPlayer = lazy(() => import("../stories/StoryPlayer"));

/** Stands in for the guided tour when its code did not arrive: the tour gives way, and the welcome it was holding back
 * shows. A greeting that could not be fetched is not worth an error box on a first visit. */
function TutorialLost({ onLost }: TutorialProps) {
  useEffect(() => { onLost(); }, [onLost]);
  return null;
}
/** The guided tour of the page (Tutorial.tsx): fetched on a first visit, or when About asks for it again. */
export const Tutorial = lazy<ComponentType<TutorialProps>>(() => import("./Tutorial").catch(() => ({ default: TutorialLost })));

const loadCards = () => import("./CardSlot");
const loadObjectCard = () => import("../catalogue/ObjectCard");
const loadWatching = () => import("../watching/WatchingSection");
export const SatelliteSlot = lazy(() => loadCards().then((m) => ({ default: m.SatelliteSlot })));
export const EventSlot = lazy(() => loadCards().then((m) => ({ default: m.EventSlot })));
export const PointSlot = lazy(() => loadCards().then((m) => ({ default: m.PointSlot })));
export const ObjectCard = lazy(() => loadObjectCard().then((m) => ({ default: m.ObjectCard })));
export const WatchingSection = lazy(() => loadWatching().then((m) => ({ default: m.WatchingSection })));

let cardsAsked = false;
/** Starts fetching the cards' code the first time a pointer or a key is used on the globe, so a click's card is usually
 * in before the click is decided. A failure here is not reported: the card's own import fails the same way, and its
 * error boundary says so with the remedy. */
export function preloadCards(): void {
  if (cardsAsked) return;
  cardsAsked = true;
  for (const load of [loadCards, loadObjectCard, loadWatching]) load().catch(() => undefined);
}

const LOADERS: Record<Drawer, () => Promise<unknown>> = {
  layers: loadLayers, events: loadEvents, satellites: loadSatellites, places: loadPlaces,
};

/** Starts fetching a drawer's list as its tab is pointed at or focused, so it is usually in before the press lands.
 * A chunk that fails here is not reported: the drawer's own import of it fails the same way when it opens, and its
 * error boundary says so with the remedy. */
export function preloadDrawer(id: Drawer): void {
  LOADERS[id]().catch(() => undefined);
}
