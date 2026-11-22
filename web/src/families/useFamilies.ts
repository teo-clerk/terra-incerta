// The phase 4 families on the globe page, gathered (fusion phase 4): launches and mapped perimeters so far. GlobeView
// asks this one hook for the Events drawer's extra sections, the card of a selected family record, the layers the
// click test asks, where a linked record is, and the evidence a matched event's card gains.

import { createElement, Fragment, useCallback, useMemo, type ReactNode } from "react";
import type { CesiumWidget } from "@cesium/engine";
import type { EarthEvent } from "../events/types";
import { usePerimeters } from "../fires/usePerimeters";
import type { Nearable, ScreenPoint } from "../globe/picking";
import type { Drawer } from "../globe/reveal";
import type { FamilyName, Selection } from "../globe/selection";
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
  onBack: (() => void) | null;
  onClose: () => void;
};

const selectedOf = (current: Selection | null, family: FamilyName) => (current?.kind === "family" && current.family === family ? current.id : null);

export function useFamilies(viewer: CesiumWidget | null, { drawer, visible, current, events, openEvent, at, now, open, onBack, onClose }: Options): FamiliesView {
  const drawerOpen = drawer === "events";
  const common = { drawerOpen, visible, at, now, onBack, onClose };
  const launches = useLaunches(viewer, { ...common, selected: selectedOf(current, "launch"), onOpen: useCallback((l) => open("launch", l.id, l), [open]) });
  const perimeters = usePerimeters(viewer, {
    ...common, selected: selectedOf(current, "perimeter"), wildfireOpen: openEvent?.kind === "fire", events,
    onOpen: useCallback((p) => open("perimeter", p.id, p), [open]),
  });
  const layers = useMemo(() => [...launches.layers, ...perimeters.layers], [launches.layers, perimeters.layers]);
  const { openHit: openLaunch, launchOf } = launches;
  const { openHit: openPerimeter, perimeterOf, evidenceFor: perimeterEvidence } = perimeters;
  const openHit = useCallback((hit: ScreenPoint) => {
    if (hit.kind === "launch") { openLaunch(hit.id); return true; }
    if (hit.kind === "perimeter") { openPerimeter(hit.id); return true; }
    return false;
  }, [openLaunch, openPerimeter]);
  const placeOf = useCallback((family: FamilyName, id: string) => (family === "launch" ? launchOf(id) : perimeterOf(id)), [launchOf, perimeterOf]);
  const evidenceFor = useCallback((event: EarthEvent, measured: { burnedKm2: number; boxKm2: number } | null) =>
    createElement(Fragment, null, perimeterEvidence(event.id, measured)), [perimeterEvidence]);
  const sections = createElement(Fragment, null, launches.drawer, perimeters.drawer);
  const card = current?.kind === "family" ? (current.family === "launch" ? launches.card : perimeters.card) : null;
  return { drawer: sections, card, layers, openHit, placeOf, evidenceFor };
}
