// The observatory's main view: a full-screen globe, running on under the header, where every marker opens a
// card. Drawers on the left list what can be explored (layers, live events, satellites, places); the card on the right
// explains what was opened; the clock's pill at the bottom right runs the time the satellites, the daily pictures and
// the events follow.

import { JulianDate } from "@cesium/core";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { orbitPlan, seeSentence } from "../events/describe";
import { latestReport } from "../events/track";
import { EVENT_KINDS, type EarthEvent, type EventKind } from "../events/types";
import { useEventLayer } from "../events/useEventLayer";
import { useEvents } from "../events/useEvents";
import { useDepartures } from "../fieldguide/useDepartures";
import type { Loaded } from "../lib/data";
import type { ElementsFile, LayerRegistry } from "../lib/types";
import type { Place } from "../place/PlaceFinder";
import { describePoint } from "../place/search";
import { lastLocalTime, sightById, type Sight } from "../place/sights";
import { SearchBox } from "../place/SearchBox";
import { useElevation } from "../place/useElevation";
import { usePlaceIndex } from "../place/usePlaceIndex";
import { positionUnreliable, subPoint } from "../satellites/orbit";
import { canRideOrbit } from "./useStoryLink";
import { useStoryWiring } from "./useStoryWiring";
import {
  ConsoleHud, EventList, EventSlot, LayersDrawer, ObjectCard, PlaceFinder, PointSlot, preloadCards, preloadDrawer, SatelliteList, SatelliteSlot,
  StoryPlayer, Tutorial, WatchingSection,
} from "./lazyParts";
import { StoryGone } from "./StoryGone";
import { solarElevationDeg } from "../satellites/sun";
import type { Mode } from "../sentinel2/bands";
import { PairKey } from "../sentinel2/PairKey";
import { SceneKey } from "../sentinel2/SceneKey";
import { SplitHandle } from "../sentinel2/SplitHandle";
import { usePair, type FireTarget } from "../sentinel2/usePair";
import { useScene } from "../sentinel2/useScene";
import { ErrorBoundary, reloadRemedy } from "../ui/ErrorBoundary";
import { usePrefersReducedMotion } from "../ui/motion";
import { Icon } from "../ui/Icon";
import { Clock } from "../ui/Clock";
import { CatalogueSwitches } from "../catalogue/CatalogueSwitches";
import type { CatalogueObject, FeedName } from "../catalogue/decode";
import { useCatalogue } from "../catalogue/useCatalogue";
import { inkAt } from "../catalogue/tally";
import { whereIs } from "../catalogue/where";
import { cameraHeightKm, HOME, tiltView, zoomStep } from "./cesium";
import { useContextLoss } from "./contextLoss";
import { useHolds } from "./useHolds";
import { useStory } from "./useStory";
import { Chooser } from "./Chooser";
import { Invitation } from "./Invitation";
import { Welcome } from "./Welcome";
import { firstStop } from "../place/tour";
import { canPlay, chooseStory, type Story } from "./story";
import { isFirstVisit, pageStore, readDismissed, rememberDismissed, rememberVisit } from "./storyMemory";
import { LayerKey } from "../layers/LayerKey";
import { FRAME_GRAIN_MS, frameSpan, ruleOf } from "../layers/frames";
import { mayAsk } from "../layers/ask";
import { DETAIL_LAYER, detailLeads } from "./detail";
import { nowShowing, useCameraHeight, useCameraPitch, useClockDate, useHomeFraming, useSettledDay, useViewCentre, useViewer } from "./hooks";
import { NowShowing } from "./NowShowing";
import type { ScreenPoint } from "./picking";
import { parseDeepLink, sameSelection, sightPlace, useSelection, type FamilyName } from "./selection";
import { flyOblique, flyOver, keepInSight, ONE_SHEET_QUERY, type Landing } from "./flight";
import { useFleet } from "./useFleet";
import { useFontsReady, useMapLayer, usePicking, usePlaceSign, useSatelliteLayer } from "./useGlobeScene";
import { governorOf } from "./renderGovernor";
import { useImagery } from "./useImagery";
import { useLayerKey } from "./useLayerKey";
import { useTutorial } from "./useTutorial";
import { useRideAlong } from "./useRideAlong";
import { useFollow } from "../catalogue/useFollow";
import { useFamilies, type FamilyPlace } from "../families/useFamilies";
import { emptyAt, emptySentence } from "../feeds/spans";
import { burnedKm2 } from "../sentinel2/severity";
import { reveal, type Drawer } from "./reveal";
import { useTestHook } from "./useTestHook";
import { useCreditsRoom } from "./useCreditsRoom";
import { useExit } from "../ui/exit";
import { lookById, lookForKey, lookKindWords, lookPlate, measuredPlate, type LookId } from "../looks/looks";
import { useLooks } from "../looks/useLooks";
import { useConsoleMode } from "../ui/consoleMode";
import { useWind } from "../wind/useWind";
import { useShips } from "../ships/useShips";
import { isJobLink, useJobFamilies } from "./useJobFamilies";
import { useSky } from "../sky/useSky";

// A drawer's list or the readout loaded as its own chunk (lazyParts.ts): reloading the page fetches it afresh.
const RELOAD_LAYERS = reloadRemedy("them");
const RELOAD_IT = reloadRemedy("it");

type Props = { registry: Loaded<LayerRegistry>; elements: Loaded<ElementsFile> };
type ChooserState = { hits: ScreenPoint[]; x: number; y: number };

const FLY_HEIGHT_M = 2.4e6;
const MINE_FLY_HEIGHT_M = 1.2e6;
/** A ship is flown to from close enough to see its neighbours and the coast. */
const SHIP_FLY_HEIGHT_M = 1.5e5;
const SATELLITE_VIEW_M = 9e6;
/** A cell or an aircraft from a link is flown to from this high: the cell and its neighbours. */
/** A catalogue object from a link is flown to from this many times its height, so a high orbit is seen whole. */
const OBJECT_VIEW_SCALE = 1.6;
const FLY_S = 1.6;
const SIGHT_FLY_S = 2.4;
const TILT_S = 1.2;
const SHEET_FLY_S = 0.6;
/** Steeper than this the view counts as looking down; flatter, as tilted. */
const TILTED_ABOVE_DEG = -70;
const TABS: { id: Drawer; label: string; icon: "layers" | "pulse" | "satellite" | "pin" }[] = [
  { id: "layers", label: "Layers", icon: "layers" },
  { id: "events", label: "Events", icon: "pulse" },
  { id: "satellites", label: "Satellites", icon: "satellite" },
  { id: "places", label: "Places", icon: "pin" },
];
const NAMES_LAYER = "natural_earth_names";
const HOME_PLACE: Place = { lat: HOME.lat, lon: HOME.lon, name: HOME.name };
const ALL_KINDS = Object.fromEntries(EVENT_KINDS.map((k) => [k, true])) as Record<EventKind, boolean>;

function initialPlace(): Place {
  const sel = parseDeepLink(window.location.hash);
  return sel?.kind === "point" ? sel.place : HOME_PLACE;
}

export default function GlobeView({ registry, elements }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const credits = useRef<HTMLDivElement>(null);
  useCreditsRoom(credits);
  const viewer = useViewer(container, credits);
  const contextLost = useContextLoss(viewer);
  // Whatever a render of this view changed in the scene gets drawn: the globe draws on demand (renderGovernor.ts).
  // A child component that changes the scene on its own state, with no input and no render here, must wake it itself.
  useEffect(() => { governorOf(viewer)?.wake(); });
  const fontsReady = useFontsReady();
  const reduceMotion = usePrefersReducedMotion();
  const [clockDate, refreshClock] = useClockDate(viewer);
  const [speed, setSpeed] = useState(60);
  const [playing, setPlaying] = useState(true);
  const [clockWindow, setClockWindow] = useState<{ start: Date; stop: Date } | null>(null);
  // A story being told (useStory.ts): its layers, wind and families drawn over the visitor's, their look set aside.
  const telling = useStory({ viewer, refreshClock, clockWindow, speed, playing, setSpeed, setPlaying });
  const storyOn = telling.subject !== null;
  // Console mode (header switch): the heads-up display and the looks (looks/looks.ts). Leaving it turns the look off;
  // the reset happens during render, so no frame is drawn with a look in calm mode. A styled look is a post-process
  // over the picture; the measured one holds its registry layer on (below, where the registry is read).
  const consoleOn = useConsoleMode();
  const [look, setLook] = useState<LookId | null>(null);
  if (!consoleOn && look !== null) setLook(null);
  const lookDef = consoleOn && look && !storyOn ? lookById(look) ?? null : null;
  useLooks(viewer, lookDef?.kind === "styled" ? lookDef.id : null, reduceMotion);
  // The real star sky: the visitor's own switch in the Layers list, and always on in console mode.
  const [skyChoice, setSkyChoice] = useState(false);
  const skyOn = consoleOn || skyChoice;
  const skyState = useSky(viewer, skyOn, clockDate.getTime());
  const heightKm = useCameraHeight(viewer);
  const homeKm = useHomeFraming(viewer);
  const centre = useViewCentre(viewer);
  const tilted = useCameraPitch(viewer) > TILTED_ABOVE_DEG;
  const layers = registry.status === "ready" ? registry.data.layers : null;
  const clockDay = useSettledDay(clockDate);
  // A measured look whose layer the registry lacks is not offered.
  const lookOffered = (id: LookId) => {
    const l = lookById(id);
    return l?.kind !== "measured" || (layers?.some((x) => x.id === l.layer) ?? false);
  };
  // A look that is no longer offered is turned off (during render, as when console mode is left).
  if (look !== null && layers && !lookOffered(look)) setLook(null);
  const heldLayer = lookDef?.kind === "measured" && lookOffered(lookDef.id) ? lookDef.layer : null;
  const clockMs = clockDate.getTime();
  const imagery = useImagery(viewer, layers, heightKm, clockDay, Math.floor(clockMs / FRAME_GRAIN_MS) * FRAME_GRAIN_MS, heldLayer, () => setLook(null), storyOn ? telling.layers : null);
  const places = usePlaceIndex();
  const fleet = useFleet(elements);
  const live = useEvents();
  const [eventKinds, setEventKinds] = useState(ALL_KINDS);
  const eventLayer = useEventLayer(viewer, fontsReady, live.events, eventKinds);
  const [link] = useState(() => parseDeepLink(window.location.hash));
  const { open: openSelection, back, close, current, canBack } = useSelection();
  const [lastPlace, setLastPlace] = useState<Place>(initialPlace);
  const [drawer, setDrawer] = useState<Drawer | null>(null);
  // On a phone the card and the drawer share one sheet: whichever was opened last is in front.
  const [front, setFront] = useState<"card" | "drawer">("card");
  // Asking for a picture once lets every place opened afterwards look for its own, until the visitor stops it.
  const [sceneAsked, setSceneAsked] = useState(false);
  // The live picture's view; kept from place to place, and set by a place worth a look that has its own.
  const [sceneMode, setSceneMode] = useState<Mode>("true");
  // A fire's two pictures open side by side in infrared, where a burn scar shows best.
  const [pairMode, setPairMode] = useState<Mode>("infrared");
  const [chooser, setChooser] = useState<ChooserState | null>(null);
  const [firstVisit, setFirstVisit] = useState(() => isFirstVisit(pageStore()));
  // Today's story: undefined until the feeds settle, then chosen once, so the invitation never changes under the
  // pointer; null once there is none, or it was taken or dismissed this visit.
  const [story, setStory] = useState<Story | null | undefined>(undefined);

  const place = current?.kind === "point" ? current.place : lastPlace;
  const point = useMemo(() => ({ lat: place.lat, lon: place.lon, heightKm: 0 }), [place]);
  const rows = useDepartures(fleet.tracked, point, clockDate, fleet.errorModel);
  const elevation = useElevation(viewer, current?.kind === "point" ? place.lat : null, current?.kind === "point" ? place.lon : null);
  const selectedNorad = current?.kind === "satellite" ? current.norad : null;
  const satRecord = selectedNorad === null ? null : fleet.find(selectedNorad);
  const satTracked = selectedNorad === null ? null : fleet.tracked.find((t) => t.record.norad === selectedNorad) ?? null;
  const eventId = current?.kind === "event" ? current.id : null;
  const selectedEvent = useMemo(() => (eventId ? live.events.find((e) => e.id === eventId) ?? null : null), [eventId, live.events]);
  // The satellite catalogue (catalogue/useCatalogue.ts): fetched when a class is switched on or a link names an object;
  // the curated satellites are left out of it, drawn once, as curated.
  // Null while the curated file is loading; empty if it failed, so the catalogue still answers (nothing to leave out).
  const fleetNorads = useMemo(() => (elements.status === "ready"
    ? new Set([...fleet.tracked.map((t) => t.record.norad), ...fleet.missing.map((r) => r.norad)])
    : elements.status === "error" ? new Set<number>() : null), [elements.status, fleet.tracked, fleet.missing]);
  const objectFeed = current?.kind === "object" ? current.feed : null;
  const objectNorad = current?.kind === "object" ? current.norad : null;
  const selectedObject = useMemo(() => (objectFeed && objectNorad !== null ? { feed: objectFeed, norad: objectNorad } : null), [objectFeed, objectNorad]);
  const catalogue = useCatalogue(viewer, fleetNorads, selectedObject);
  const objectLoad = objectFeed ? catalogue.feeds[objectFeed] : null;
  const objectLoaded = objectLoad?.state === "ready" ? objectLoad.loaded : null;
  const objectRecord = objectFeed && objectNorad !== null ? catalogue.find(objectFeed, objectNorad) : null;
  const hasCard = (current?.kind === "satellite" && !!satRecord) || (current?.kind === "object" && !!objectRecord)
    || (current?.kind === "event" && !!selectedEvent) || current?.kind === "point" || current?.kind === "family" || current?.kind === "ship" || isJobLink(current ?? null);
  // What the globe draws at a glance and what waits for a tab, a card or a closer look (reveal.ts). Names fade in steps
  // of a tenth, so zooming does not restyle every name on every camera change.
  const revealed = reveal({ drawer, card: hasCard && current ? current.kind : null, heightKm, homeKm: homeKm ?? 0 });
  const namesLevel = Math.round(revealed.names * 10) / 10;
  const feedsReady = Object.values(live.feeds).every((f) => f.status === "ready");
  const feedFailed = Object.values(live.feeds).some((f) => f.status === "error");
  const layerIds = useMemo(() => new Set(layers?.map((l) => l.id) ?? []), [layers]);
  const ride = useRideAlong(viewer, selectedNorad, !!satTracked && !positionUnreliable(satTracked, clockDate));
  const follow = useFollow(viewer, current?.kind === "object" ? objectRecord : null, !!objectRecord && inkAt(objectRecord, clockDate.getTime()).draw, catalogue.layers);
  const key = useLayerKey(layers, imagery, heightKm, current?.kind === "point" ? point : null, clockMs);
  const satelliteNames = useMemo(() => Object.fromEntries([...fleet.tracked.map((t) => t.record), ...fleet.missing]
    .map((r) => [r.norad, r.name.replace(" Michael Freilich", "")])), [fleet.tracked, fleet.missing]);

  const satLayer = useSatelliteLayer(viewer, fontsReady, fleet.tracked, fleet.errorModel, setClockWindow);
  const painted = revealed.satelliteDetail || telling.paint;
  useEffect(() => { satLayer?.setDetail(painted); }, [satLayer, painted]);
  useEffect(() => { eventLayer?.setVisible(revealed.events); }, [eventLayer, revealed.events]);
  const signText = place.mine ? "You are here" : place.name;
  // The open card's place, named on the globe; an event's card has its own mark and label there instead.
  const signShown = hasCard && current?.kind !== "event";
  usePlaceSign(viewer, fontsReady, point, signText, signShown);
  const sign = useMemo(() => (signShown ? { point, text: signText } : null), [signShown, point, signText]);
  const names = useMapLayer(viewer, fontsReady, imagery.enabled[NAMES_LAYER] ?? false, namesLevel, places.index, satLayer, sign);
  const namesFailed = names.failed;
  // A volcano or sea ice is pictured at its last reported place, as a point would be; a fire as a pair.
  const eventPoint = useMemo(() => {
    if (selectedEvent?.kind !== "volcano" && selectedEvent?.kind !== "ice") return null;
    const r = latestReport(selectedEvent);
    return { lat: r.lat, lon: r.lon };
  }, [selectedEvent]);
  const fireTarget = useMemo<FireTarget | null>(() => {
    if (selectedEvent?.kind !== "fire") return null;
    const r = latestReport(selectedEvent);
    return { id: selectedEvent.id, lat: r.lat, lon: r.lon, firstReport: selectedEvent.reports[0].at };
  }, [selectedEvent]);
  // A volcano opens in infrared (hot lava glows), sea ice in true colour, until the visitor picks another view for
  // that event; a point keeps the view chosen from place to place.
  const eventKind = selectedEvent?.kind ?? null;
  const eventDefault: Mode | null = eventKind === "volcano" ? "infrared" : eventKind === "ice" ? "true" : null;
  const [eventMode, setEventMode] = useState<{ id: string; mode: Mode } | null>(null);
  const chooseEventMode = useCallback((mode: Mode) => setEventMode(eventId ? { id: eventId, mode } : null), [eventId]);
  const shownSceneMode = eventId && eventDefault ? (eventMode?.id === eventId ? eventMode.mode : eventDefault) : sceneMode;
  const scenePoint = current?.kind === "point" ? point : current?.kind === "event" ? eventPoint : null;
  const scene = useScene(viewer, scenePoint, sceneAsked, clockDate.getTime(), shownSceneMode);
  // A fire's card looks for its pair; so does a story's 10 m chapter (no card is open while a story plays).
  const pair = usePair(viewer, current?.kind === "event" ? fireTarget : telling.pairTarget, sceneAsked, clockDate.getTime(), telling.pairMode ?? pairMode);

  // An open event is the place its passes and sign are for: where it was last reported. Keyed on the values, not the
  // event object, which a refreshed feed replaces (that would cancel a fly-in waiting for the pictures).
  const eventAt = selectedEvent ? latestReport(selectedEvent) : null;
  const eventLat = eventAt?.lat ?? null, eventLon = eventAt?.lon ?? null, eventTitle = selectedEvent?.title ?? null;
  useEffect(() => {
    if (eventLat === null || eventLon === null || eventTitle === null) return;
    setLastPlace({ lat: eventLat, lon: eventLon, name: eventTitle });
  }, [eventLat, eventLon, eventTitle]);

  const fly = useCallback((lon: number, lat: number, height: number, landing?: Landing) => {
    if (viewer) flyOver(viewer, lon, lat, height, reduceMotion ? 0 : FLY_S, landing);
  }, [viewer, reduceMotion]);

  /** A touched place stays in sight above the card a phone is about to raise over it. */
  const stayInSight = useCallback((lon: number, lat: number) => {
    if (viewer) keepInSight(viewer, lon, lat, reduceMotion ? 0 : SHEET_FLY_S);
  }, [viewer, reduceMotion]);

  /** Bring a satellite into view if it is off screen or behind the Earth. */
  const showSatellite = useCallback((norad: number) => {
    if (!viewer || satLayer?.screenPoints().some((p) => p.id === `sat-${norad}`)) return;
    const t = fleet.tracked.find((x) => x.record.norad === norad);
    const sub = t ? subPoint(t, JulianDate.toDate(viewer.clock.currentTime)) : null;
    if (sub) fly(sub.lon, sub.lat, Math.max(SATELLITE_VIEW_M, cameraHeightKm(viewer) * 1000));
  }, [viewer, satLayer, fleet.tracked, fly]);

  const focusGlobe = useCallback(() => container.current?.focus({ preventScroll: true }), []);
  const closeCard = useCallback(() => { close(); focusGlobe(); }, [close, focusGlobe]);
  // The card and the drawers leave the way they came (ui/exit.ts): a close waits for the exit, and is dropped if
  // anything opens meanwhile, the same card or drawer included.
  const cardId = current ? `${current.kind}:${current.kind === "satellite" ? current.norad : current.kind === "object" ? `${current.feed}-${current.norad}`
    : current.kind === "event" || current.kind === "family" ? current.id : current.kind === "ship" ? current.mmsi
    : current.kind === "point" ? `${current.place.lat},${current.place.lon}` : current.id}` : null;
  const { leaving: cardLeaving, leave: leaveCard, stay: keepCard } = useExit(cardId, closeCard);
  // A drawer closed from inside (Escape) hands the focus back to its tab rather than dropping it on the page.
  const closeDrawer = useCallback(() => {
    const inside = document.getElementById("drawer")?.contains(document.activeElement) ?? false;
    const tab = inside ? document.querySelector<HTMLElement>('.hud-tab[aria-expanded="true"]') : null;
    setDrawer(null);
    tab?.focus();
  }, []);
  const { leaving: drawerLeaving, leave: leaveDrawer, stay: keepDrawer } = useExit(drawer, closeDrawer);

  /** On a phone a card replaces the drawer (they share the sheet); on a wider screen both stay open. */
  const cardToFront = useCallback(() => {
    keepCard();
    setFront("card");
    if (window.matchMedia(ONE_SHEET_QUERY).matches) setDrawer(null);
  }, [keepCard]);

  const openPoint = useCallback((p: Place) => {
    setLastPlace(p);
    cardToFront();
    openSelection({ kind: "point", place: p });
  }, [openSelection, cardToFront]);

  // The ground beneath a ridden satellite, in the point card, flown down to: its 10 m picture still waits for the
  // card's own press. The ride ends first, so the flight is not fought by the follow.
  const seeBeneath = (t: typeof satTracked) => {
    const g = t ? subPoint(t, JulianDate.toDate(viewer?.clock.currentTime ?? JulianDate.now())) : null;
    if (!g) return;
    ride.stop();
    openPoint({ lat: g.lat, lon: g.lon, name: describePoint(places.index, g.lat, g.lon).title });
    fly(g.lon, g.lat, FLY_HEIGHT_M);
  };

  const openSatellite = useCallback((norad: number, focus: boolean) => {
    cardToFront();
    openSelection({ kind: "satellite", norad });
    if (focus) showSatellite(norad);
  }, [openSelection, showSatellite, cardToFront]);

  const openEvent = useCallback((e: EarthEvent, focus: boolean) => {
    cardToFront();
    openSelection({ kind: "event", id: e.id });
    if (focus) { const r = latestReport(e); fly(r.lon, r.lat, FLY_HEIGHT_M); }
  }, [openSelection, cardToFront, fly]);

  /** Bring a catalogue object into view, if it is drawn at the clock's time (the card says why one is not). */
  const flyToObject = useCallback((o: CatalogueObject) => {
    if (!viewer) return;
    const at = JulianDate.toDate(viewer.clock.currentTime);
    const p = inkAt(o, at.getTime()).draw ? whereIs(o, at) : null;
    if (p) fly(p.lon, p.lat, Math.max(SATELLITE_VIEW_M, p.heightKm * 1000 * OBJECT_VIEW_SCALE));
  }, [viewer, fly]);

  // Letting go of a followed station by its button or the card's close: the camera flies back out over it rather than
  // staying a few hundred metres from where the station was.
  const letGo = (o: CatalogueObject) => { follow.stop(); flyToObject(o); };

  const openObject = useCallback((feed: FeedName, norad: number, focus = false) => {
    cardToFront();
    openSelection({ kind: "object", feed, norad });
    const o = focus ? catalogue.find(feed, norad) : null;
    if (o) flyToObject(o);
  }, [openSelection, cardToFront, catalogue, flyToObject]);

  // The phase 4 families (families/useFamilies.ts): each one's code and file fetched the first time the Events drawer
  // opens, a card that wants it opens, or a link names one of its records.
  const openFamily = useCallback((family: FamilyName, id: string, at: FamilyPlace) => {
    cardToFront();
    openSelection({ kind: "family", family, id });
    fly(at.lon, at.lat, at.heightM ?? FLY_HEIGHT_M);
  }, [cardToFront, openSelection, fly]);
  const nameOf = useCallback((lat: number, lon: number) => describePoint(places.index, lat, lon).title, [places.index]);
  const openGround = useCallback((lat: number, lon: number) => {
    openPoint({ lat, lon, name: nameOf(lat, lon) });
    fly(lon, lat, FLY_HEIGHT_M);
  }, [openPoint, nameOf, fly]);
  const families = useFamilies(viewer, { drawer, visible: revealed.events, current, events: live.events, openEvent: selectedEvent,
    at: clockDate, now: new Date(), open: openFamily, openGround, nameOf, onBack: canBack ? back : null, onClose: leaveCard, story: telling.families });
  // Ships from Digitraffic (ships/useShips.ts): asked only once their switch is on.
  const [shipsOn, setShipsOn] = useState(false);
  const openShip = useCallback((mmsi: number, at: { lat: number; lon: number } | null) => {
    cardToFront();
    openSelection({ kind: "ship", mmsi });
    if (at) fly(at.lon, at.lat, SHIP_FLY_HEIGHT_M);
  }, [cardToFront, openSelection, fly]);
  const flyToShip = useCallback((lat: number, lon: number) => fly(lon, lat, SHIP_FLY_HEIGHT_M), [fly]);
  const turnShipsOn = useCallback(() => setShipsOn(true), []);
  const ships = useShips(viewer, { on: shipsOn, atMs: clockMs, onOpenLayers: () => showDrawer("layers"), selected: current?.kind === "ship" ? current.mmsi : null,
    open: openShip, fly: flyToShip, onTurnOn: turnShipsOn, onBack: canBack ? back : null, onClose: leaveCard });
  // The aircraft, the interference map and the road cameras (useJobFamilies.tsx): their files are this site's.
  const jobs = useJobFamilies(viewer, { link, current, atMs: clockMs, onOpenLayers: () => showDrawer("layers"), cardToFront, openSelection, openPoint, nameOf,
    onBack: canBack ? back : null, onClose: leaveCard });
  const { gnss, openCell } = jobs;
  const nearLayers = useMemo(() => [...catalogue.layers, ...families.layers, ...ships.layers, ...jobs.layers],
    [catalogue.layers, families.layers, ships.layers, jobs.layers]);
  useTestHook(viewer, { satellites: satLayer, events: eventLayer, objects: catalogue.layers, names: names.layer, sign: !!sign, drawn: imagery.enabled,
    families: families.layers, floods: families.floodsDrawn, ships: ships.drawn, gnss: gnss.drawn, aircraft: jobs.aircraft.drawn, cameras: jobs.cameras.drawn }, refreshClock, (current?.kind === "event" && fireTarget) || telling.pairTarget ? pair : scene, telling.handle);

  const pickEvent = useCallback((e: EarthEvent) => openEvent(e, true), [openEvent]);
  const toggleKind = useCallback((kind: EventKind, on: boolean) => setEventKinds((prev) => ({ ...prev, [kind]: on })), []);

  const openHit = useCallback((h: ScreenPoint) => {
    if (h.kind === "satellite") { openSatellite(Number(h.id.slice(4)), false); return; }
    if (families.openHit(h) || ships.openHit(h) || jobs.openHit(h)) return;
    if (h.kind === "object") {
      const m = /^obj-(catalogue|starlink)-(\d{1,7})$/.exec(h.id);
      if (m) openObject(m[1] as FeedName, Number(m[2]));
      return;
    }
    const e = live.events.find((x) => `evt-${x.id}` === h.id);
    if (e) { openEvent(e, false); const r = latestReport(e); stayInSight(r.lon, r.lat); }
  }, [stayInSight, openSatellite, openObject, openEvent, live.events, families.openHit, ships.openHit, jobs.openHit]);

  const dismissChooser = useCallback(() => { setChooser(null); focusGlobe(); }, [focusGlobe]);

  const pickHandlers = useMemo(() => ({
    onMarkers: (hits: ScreenPoint[], x: number, y: number) => {
      if (hits.length === 1) { setChooser(null); openHit(hits[0]); }
      else setChooser({ hits, x, y });
    },
    onGround: (lat: number, lon: number) => {
      setChooser(null);
      // Inside a red or amber cell of the interference map, its card; anywhere else, the place's.
      const cell = gnss.openableAt(lat, lon);
      if (cell) openCell(cell.id, { lat, lon });
      else { openPoint({ lat, lon, name: describePoint(places.index, lat, lon).title }); stayInSight(lon, lat); }
    },
  }), [openHit, openPoint, stayInSight, places.index, gnss.openableAt, openCell]);
  usePicking(viewer, satLayer, eventLayer, nearLayers, { norad: selectedNorad, event: eventId }, pickHandlers);

  // A shared link lands on what it names: a point is flown to; a satellite once it is drawn; an event once its
  // feed has arrived. A place worth a look lands through the sight effect further down. If the visitor has opened
  // something else meanwhile, the link has been overtaken and does not land.
  const landed = useRef(false);
  const linkedEvent = link?.kind === "event" ? live.events.find((e) => e.id === link.id) ?? null : null;
  const { placeOf } = families;
  const { flyWhenSeen } = ships;
  const linkedRecord = link?.kind === "family" ? placeOf(link.family, link.id) : undefined;
  const linkedJob = jobs.linkTarget;
  useEffect(() => {
    if (!viewer || landed.current) return;
    if (!link || (link.kind === "point" && link.place.sight) || !sameSelection(current ?? undefined, link)) { landed.current = true; return; }
    if (link.kind === "satellite" && !satLayer) return;
    // A catalogue object once its file has arrived (a link to one it does not hold is closed below).
    if (link.kind === "object" && !objectRecord) return;
    // Until every feed has answered (a failed one can be asked again), the linked event may still turn up.
    if (link.kind === "event" && !linkedEvent && !feedsReady) return;
    if (link.kind === "family" && linkedRecord === undefined) return;
    if (isJobLink(link) && linkedJob === undefined) return;
    landed.current = true;
    if (link.kind === "ship") flyWhenSeen(link.mmsi);
    if (link.kind === "point") fly(link.place.lon, link.place.lat, FLY_HEIGHT_M);
    else if (link.kind === "satellite") showSatellite(link.norad);
    else if (link.kind === "object" && objectRecord) flyToObject(objectRecord);
    else if (linkedEvent) { const r = latestReport(linkedEvent); fly(r.lon, r.lat, FLY_HEIGHT_M); }
    else if (linkedRecord) fly(linkedRecord.lon, linkedRecord.lat, linkedRecord.heightM ?? FLY_HEIGHT_M);
    else if (linkedJob) fly(linkedJob.lon, linkedJob.lat, linkedJob.heightM);  // a cell, an aircraft where it was heard, a camera
  }, [viewer, link, current, satLayer, objectRecord, linkedEvent, linkedRecord, linkedJob, feedsReady, fly, showSatellite, flyToObject, flyWhenSeen]);

  // A link to a record its family's file does not list opens nothing (while the file has failed, it is kept).
  const unlisted = current?.kind === "family" && placeOf(current.family, current.id) === null;
  useEffect(() => { if (unlisted) close(); }, [unlisted, close]);

  // A link to an event the feeds no longer list (or never did) opens nothing. While a feed has failed the link is
  // kept: "Try again" may bring its event back.
  useEffect(() => {
    if (eventId && feedsReady && !selectedEvent) close();
  }, [eventId, feedsReady, selectedEvent, close]);

  // A link to an object its file does not hold opens nothing either (while the file has failed, it is kept).
  useEffect(() => {
    if (objectLoad?.state === "ready" && objectNorad !== null && !objectRecord) close();
  }, [objectLoad, objectNorad, objectRecord, close]);

  // A link to a satellite this page does not know opens nothing, so it should not hold a selection either.
  useEffect(() => {
    if (elements.status === "ready" && selectedNorad !== null && !satRecord) close();
  }, [elements.status, selectedNorad, satRecord, close]);

  // Opening anything ends the first visit for good.
  useEffect(() => {
    if (hasCard && firstVisit) { setFirstVisit(false); rememberVisit(pageStore()); }
  }, [hasCard, firstVisit]);
  const feedsSettled = Object.values(live.feeds).every((f) => f.status !== "loading");
  useEffect(() => {
    if (story !== undefined || !feedsSettled) return;
    setStory(chooseStory(live.events, Date.now(), readDismissed(pageStore())));
  }, [story, feedsSettled, live.events]);

  const { setClock, stepDay, holdAt, seeFromOrbit, seeScene } = useHolds({
    viewer, refreshClock, clockWindow, setDrawer, setPlaying, layers, layerIds, imagery, fly });
  // The first ask flies to the picture once it is found; later places only find theirs, and the card offers Fly in.
  // Opening another place, or a search that ends without a picture, cancels the pending flight.
  const flyWhenFound = useRef(false);
  const askScene = useCallback((on: boolean) => { flyWhenFound.current = on; setSceneAsked(on); }, []);
  // Wider view (and back) flies to the new picture once it is found, as the first ask does.
  const sceneView = useMemo(() => ({ ...scene, setWide: (on: boolean) => { flyWhenFound.current = true; scene.setWide(on); } }), [scene]);
  const sceneFound = scene.state.kind === "ready" ? scene.state.found : null;
  const sceneEnded = scene.state.kind === "none" || scene.state.kind === "error";
  useEffect(() => { flyWhenFound.current = false; }, [point]);
  useEffect(() => { if (sceneEnded) flyWhenFound.current = false; }, [sceneEnded]);
  const seeSceneRef = useRef(seeScene);
  useEffect(() => { seeSceneRef.current = seeScene; });
  useEffect(() => {
    if (!sceneFound || !flyWhenFound.current) return;
    flyWhenFound.current = false;
    seeSceneRef.current(sceneFound);
  }, [sceneFound]);
  // A fire's pair is flown to the same way, with the clock at the newer picture (the older shows too).
  const pairFound = pair.state.kind === "ready" ? pair.state.after : null;
  const pairEnded = pair.state.kind === "none" || pair.state.kind === "error";
  useEffect(() => { if (pairEnded) flyWhenFound.current = false; }, [pairEnded]);
  useEffect(() => {
    if (!pairFound || !flyWhenFound.current) return;
    flyWhenFound.current = false;
    seeSceneRef.current(pairFound);
  }, [pairFound]);
  const eventFound = pairFound ?? sceneFound;
  // Stable handlers for the event's picture section, which is memoised against the clock's ticks.
  const eventFoundRef = useRef(eventFound);
  const holdAtRef = useRef(holdAt);
  useEffect(() => { eventFoundRef.current = eventFound; holdAtRef.current = holdAt; });
  const flyToEventPicture = useCallback(() => { const f = eventFoundRef.current; if (f) seeSceneRef.current(f); }, []);
  const holdEventPicture = useCallback(() => { const f = eventFoundRef.current; if (f) holdAtRef.current(f.scene.taken.getTime(), []); }, []);
  /** A place worth a look, seen at an angle that shows its shape, at the local time that shows it best. */
  const shownSight = useRef<string | null>(null);
  const showSight = (s: Sight) => {
    shownSight.current = s.id;
    // holdAt closes the drawer just after, before the page is drawn again: the flight frames the place without it.
    if (viewer) flyOblique(viewer, { lon: s.lon, lat: s.lat, groundM: s.groundM, ...s.view }, reduceMotion ? 0 : SIGHT_FLY_S, { drawerClosing: true });
    holdAt(lastLocalTime(Date.now(), s.lon, s.localHour), s.layers);
    if (s.picture) setSceneMode(s.picture);
  };
  // The open card's place worth a look is shown once each time it becomes the open card: opened from the list,
  // followed from a link, or reached with Back. It waits for the layer list (so its layers can be switched on) and
  // for the satellites, whose first drawing resets the clock. Running after the card is drawn also lets a phone
  // frame it against the card's real height.
  const openSightId = current?.kind === "point" ? current.place.sight ?? null : null;
  const fleetSettled = !!satLayer || elements.status === "error" || (elements.status === "ready" && fleet.tracked.length === 0);
  const sightReady = !!viewer && !!layers && fleetSettled;
  useEffect(() => {
    if (!openSightId) { shownSight.current = null; return; }
    if (!sightReady || shownSight.current === openSightId) return;
    const s = sightById(openSightId);
    // showSight is this render's, so it reads this render's clock window, layers and imagery. It is left out of the
    // dependencies on purpose: it is a new function every render, and the place is shown once per opening, not per render.
    if (s) showSight(s);
  }, [openSightId, sightReady]);
  /** Asked for again while open, a place is flown back to; otherwise opening its card shows it. */
  const openSight = (s: Sight) => {
    if (openSightId !== s.id) openPoint(sightPlace(s));
    else if (sightReady) showSight(s);
  };
  const endFirstVisit = () => { setFirstVisit(false); rememberVisit(pageStore()); };
  const takeStory = (s: Story) => {
    setStory(null);
    endFirstVisit();
    if (s.kind === "sight") { openSight(s.sight); return; }
    // The story was latched when the feeds settled; a refresh since may carry a newer report of the same event.
    const event = live.events.find((e) => e.id === s.event.id) ?? s.event;
    openEvent(event, false);
    seeFromOrbit(event);
  };
  // Starting and ending a story, from the invitation, a satellite's card or the address (useStoryWiring.ts).
  const wiring = useStoryWiring({ viewer, telling, layersReady: !!layers, hasCard, drawerOpen: !!drawer, selecting: current !== null,
    events: live.events, recentStatus: live.feeds.recent.status, elementsStatus: elements.status, fleet, place, rows, flyWhenFound,
    stopCamera: () => { setStory(null); endFirstVisit(); ride.stop(); follow.stop(); ships.stopFollow(); },
    closeCard: close, closeDrawer: () => setDrawer(null), focusGlobe, askScene: () => setSceneAsked(true) });
  const { playStory, rideOrbit, link: storyLink, storyAsk, endStory, endRemedy } = wiring;
  const { gone: linkGone, dismiss: dismissLink } = storyLink;
  /** Space and the arrows steer a story while the globe, or nothing, has the focus. */
  const storyKeys = useCallback((t: EventTarget | null) => t === null || t === document.body || (t instanceof Node && !!container.current?.contains(t)), []);
  const dismissStory = (s: Story) => {
    rememberDismissed(pageStore(), s.id);
    setStory(null);
    endFirstVisit();
    // Its button is gone with it: the focus goes to the globe, not to the top of the page.
    focusGlobe();
  };

  // Page Up and Page Down step the clock a day while the globe (or nothing) has focus; anywhere else they keep
  // their usual job of scrolling a drawer or a card.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.key !== "PageUp" && e.key !== "PageDown") || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as Node | null;
      if (target && target !== document.body && !container.current?.contains(target)) return;
      e.preventDefault();
      stepDay(e.key === "PageUp" ? 1 : -1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stepDay]);

  const failure = registry.status === "error" ? registry.message : elements.status === "error" ? elements.message : null;
  const landing = !hasCard && !drawer && !failure && !contextLost && !storyOn && !storyLink.pending && !storyLink.gone;
  const showDrawer = (id: Drawer) => { keepDrawer(); setDrawer(id); setFront("drawer"); };
  // The guided tour of the page: by itself on a first visit, and again from About (useTutorial.ts).
  const tutorial = useTutorial({ landing, selecting: current !== null, taken: hasCard || storyOn, drawer, showDrawer, leaveDrawer, closeDrawer: () => setDrawer(null),
    makeWay: () => { close(); setDrawer(null); setChooser(null); telling.end(); storyLink.dismiss(); },
    endFirstVisit: () => { if (firstVisit) { setStory(null); endFirstVisit(); } }, focusGlobe });
  const { step: tutorialStep, theirDrawer, lost: endTutorial } = tutorial;
  // A tour of a stopped globe would ask for what cannot be done: it gives way, and is offered again after the reload.
  useEffect(() => { if (contextLost) endTutorial(); }, [contextLost, endTutorial]);
  const skipTutorial = useRef(tutorial.skip);
  useEffect(() => { skipTutorial.current = tutorial.skip; });

  // Escape walks back: a story, the chooser, the guided tour (after a drawer the visitor opened), then an open drawer, then the card's history, then the card itself.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (storyOn) endStory();
      else if (linkGone) { dismissLink(); focusGlobe(); }
      else if (chooser) dismissChooser();
      else if (tutorialStep !== null && !theirDrawer) skipTutorial.current();
      else if (drawer && !drawerLeaving) leaveDrawer();
      else if (canBack) back();
      else if (current && !cardLeaving) leaveCard();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [storyOn, endStory, linkGone, dismissLink, focusGlobe, chooser, tutorialStep, theirDrawer, drawer, drawerLeaving, canBack, current, cardLeaving, back, leaveCard, leaveDrawer, dismissChooser]);

  const handlePick = (p: Place) => {
    openPoint(p);
    fly(p.lon, p.lat, p.mine ? MINE_FLY_HEIGHT_M : FLY_HEIGHT_M);
  };
  const handleSpeed = (m: number) => {
    setSpeed(m);
    setPlaying(true);
    if (viewer) { viewer.clock.multiplier = m; viewer.clock.shouldAnimate = true; }
  };
  const handlePlay = (on: boolean) => {
    setPlaying(on);
    if (viewer) viewer.clock.shouldAnimate = on;
  };
  const zoom = (direction: 1 | -1) => { if (viewer) zoomStep(viewer, direction); };
  const handleGlobeKey = (event: KeyboardEvent) => {
    // Ctrl/Cmd with + or − is the browser's own page zoom: leave it alone.
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // While a story plays the visitor's look is set aside, so the look keys wait for it to end.
    const asked = consoleOn && !storyOn ? lookForKey(event.key) : undefined;
    if (asked !== undefined) { if (asked === null || lookOffered(asked)) setLook(asked); return; }
    if (event.key === "+" || event.key === "=") zoom(1);
    else if (event.key === "-" || event.key === "_") zoom(-1);
  };
  /** From the welcome, which goes as the drawer opens: the focus moves to the drawer's tab, not to the top of the page. */
  const openEventsList = () => {
    showDrawer("events");
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.hud-tab[aria-expanded="true"]')?.focus());
  };
  // A tab pressed again while its drawer leaves brings it back.
  const toggleDrawer = (id: Drawer) => { if (drawer === id && !drawerLeaving) leaveDrawer(); else showDrawer(id); };
  const setLayers = (ids: string[], on: boolean) => ids.forEach((id) => imagery.toggle(id, on));
  const [windOn, setWindOn] = useState(false);
  const wind = useWind(viewer, { on: windOn || telling.wind, atMs: clockMs, reduceMotion, plateActive: !drawer, onOpenLayers: () => showDrawer("layers") });
  // The frame layers switched on say until when they have a picture, as the families do, for the clock's popover.
  const frameSpans = layers
    ? layers.filter((l) => !l.part_of && imagery.enabled[l.id] && mayAsk(l) && l.tiles.temporal === "subdaily").flatMap((l) => frameSpan(l.title, ruleOf(l.tiles), Date.now()) ?? [])
    : [];

  const centreInDark = centre ? solarElevationDeg(clockDate, centre.lat, centre.lon) < 0 : false;
  // The plate names the close-up once it covers the mosaic more than not, and only if its pictures come.
  const closeUp = imagery.detailArrived && detailLeads(imagery.detail, heightKm, imagery.opacity[DETAIL_LAYER] ?? 1);
  const showing = layers ? nowShowing(layers, imagery.enabled, heightKm, centreInDark, closeUp) : null;
  // A first visit is welcomed at once, without waiting for the feeds, once the guided tour is done; afterwards the
  // day's story is offered.
  const welcomed = firstVisit && landing && !tutorial.on;
  const offered = !firstVisit && landing && !tutorial.on && story ? story : null;
  const keyed = Boolean(key) || (pair.state.kind === "ready" && pair.shown) || (scene.state.kind === "ready" && !scene.hidden);
  // A styled look says whether the keys below still apply; the measured one says what measured it, and when.
  const lookText = !lookDef ? null
    : lookDef.kind === "styled" ? lookPlate(lookDef, keyed || revealed.satelliteDetail)
      : heldLayer ? measuredPlate(lookDef, imagery.shown[heldLayer]?.day ?? null, imagery.failing[heldLayer] ?? false) : null;
  const common = { now: clockDate, rows, fleet, places: places.index, onBack: canBack ? back : null, onClose: leaveCard };

  return (
    <div className={`globe-wrap front-${front}${hasCard ? " has-card" : ""}${drawer ? " has-drawer" : ""}${cardLeaving ? " card-leaving" : ""}${drawerLeaving ? " drawer-leaving" : ""}${imagery.detailArrived && imagery.detail > 0 ? " has-detail" : ""}${tutorialStep !== null ? " touring" : ""}`}>
      <div ref={container} className="globe" role="application" tabIndex={0} onKeyDown={(e) => { preloadCards(); handleGlobeKey(e); }}
        onPointerMove={preloadCards} onPointerDown={preloadCards}
        aria-keyshortcuts={`${consoleOn ? "0 1 2 3 4 5 " : ""}Plus -${storyOn ? " Space ArrowLeft ArrowRight Escape" : ""}`}
        aria-label={`Globe lit by the real sun. Click a satellite, an event or a place to open its card, or use the Layers, Events, Satellites and Places lists. Plus and minus keys zoom.${storyOn ? " While a story plays, Space pauses it, the arrow keys step its chapters and Escape ends it." : ""}${consoleOn ? " Number keys 1 to 4 choose a styled look, 5 the measured thermal view, 0 the plain picture." : ""}`} />
      {/* Early in the page, so the keyboard reaches its button straight from the globe; drawers and cards lie over it. */}
      {contextLost && (
        <div className="error-box lost-globe" role="alert">
          <p>The globe has stopped: the browser lost the graphics context it was drawn with. This happens when the graphics
            processor resets or memory runs short, most often on a phone. It cannot be redrawn reliably from here; reload
            the page to start it afresh.</p>
          <button type="button" className="plate-button" onClick={() => window.location.reload()}>Reload the page</button>
        </div>
      )}
      {tutorialStep !== null && (
        <Suspense fallback={null}>
          <Tutorial step={tutorialStep} speed={playing ? speed : 0} layer={showing?.id ?? null}
            onNext={tutorial.next} onBack={tutorial.back} onSkip={tutorial.skip} onZoom={zoom} onLost={tutorial.lost} />
        </Suspense>
      )}
      <SplitHandle viewer={viewer} view={pair} onLeave={focusGlobe} />
      {consoleOn && !contextLost && <ErrorBoundary part="The readout" remedy={RELOAD_IT}><Suspense fallback={null}>
        <ConsoleHud viewer={viewer} at={clockDate} look={storyOn ? null : look} offered={lookOffered} onLook={setLook} /></Suspense></ErrorBoundary>}
      {/* Shown on a phone only while a sheet hides the display and the plates (narrow.css). */}
      {lookDef && !contextLost && (
        <div className="look-pill">
          <span className="look-pill-text"><strong>{lookDef.name}</strong> · {lookKindWords(lookDef)}</span>
          <button type="button" className="tile-button look-pill-off" aria-label="Turn the look off" onClick={() => setLook(null)}>Off</button>
        </div>
      )}
      {/* Kept mounted, so a change of look is announced (a live region added with its text often is not). */}
      <p className="visually-hidden" role="status">{consoleOn ? lookText ?? "No look: the plain picture." : ""}</p>
      {/* The story's chapter, announced from here, so a player that has just arrived is heard too. */}
      <p className="visually-hidden" role="status">{telling.status}</p>
      <p className="visually-hidden" role="status">{ships.status}</p>
      {storyLink.gone && !contextLost && <StoryGone text={storyLink.gone} onClose={() => { storyLink.dismiss(); focusGlobe(); }} />}
      {telling.subject && viewer && layers && !contextLost && (
        <div className="story-slot">
          <ErrorBoundary part="The story" remedy={endRemedy}>
            <Suspense fallback={<p className="story-wait">Loading the story…</p>}>
              <StoryPlayer viewer={viewer} telling={telling} subject={telling.subject} layers={layers} clockWindow={clockWindow}
                windowPending={!clockWindow && (elements.status === "loading" || fleet.tracked.length > 0)} fires={families.storyFires} cyclones={families.storyCyclones}
                picture={{ asked: sceneAsked, onAsk: storyAsk, onStop: () => askScene(false), view: pair }} reduceMotion={reduceMotion} keyScope={storyKeys} onEnd={endStory} />
            </Suspense>
          </ErrorBoundary>
        </div>
      )}
      <div className="hud-top">
        <SearchBox index={places.index} failed={places.failed} onPick={handlePick} />
        <nav className="hud-tabs" aria-label="Explore">
          {TABS.map((t) => (
            <button key={t.id} type="button" className="hud-tab" data-tab={t.id} aria-expanded={drawer === t.id} aria-controls={drawer === t.id ? "drawer" : undefined}
              aria-describedby={t.id === "events" && feedFailed ? "events-feed-failed" : undefined} onClick={() => toggleDrawer(t.id)}
              onPointerEnter={() => preloadDrawer(t.id)} onPointerDown={() => preloadDrawer(t.id)} onFocus={() => preloadDrawer(t.id)}>
              <Icon name={t.icon} size={16} /> {t.label}
              {t.id === "events" && feedFailed && <span className="tab-badge" aria-hidden="true">!</span>}
            </button>
          ))}
        </nav>
        {feedFailed && <span id="events-feed-failed" className="visually-hidden">An event feed did not load.</span>}
        {drawer && (
          <section id="drawer" className="drawer" aria-label={TABS.find((t) => t.id === drawer)?.label}>
            {drawer === "layers" && layers && (
              <ErrorBoundary part="The layers" remedy={RELOAD_LAYERS}>
              <Suspense fallback={<p className="drawer-note">Loading the layers…</p>}>
                <LayersDrawer layers={layers} enabled={imagery.enabled} opacity={imagery.opacity} held={heldLayer}
                  failing={namesFailed ? { ...imagery.failing, [NAMES_LAYER]: true } : imagery.failing}
                  shown={imagery.shown} loading={imagery.loading} satelliteNames={satelliteNames} clockMs={clockMs}
                  onToggle={imagery.toggle} onOpacity={imagery.setAlpha} onSatellite={(n) => openSatellite(n, true)}
                  sky={{ on: skyOn, locked: consoleOn, state: skyState, onToggle: setSkyChoice }}
                  wind={{ on: windOn, state: wind.state, onToggle: setWindOn, onRetry: wind.retry }}
                  ships={{ on: shipsOn, state: ships.state, onToggle: setShipsOn, onRetry: ships.retry }}
                  jobs={jobs.rows} />
              </Suspense>
              </ErrorBoundary>
            )}
            {drawer === "events" && (
              <ErrorBoundary part="The events" remedy={RELOAD_LAYERS}>
              <Suspense fallback={<p className="drawer-note">Loading the events…</p>}>
                <EventList events={live.events} feeds={live.feeds} kinds={eventKinds} at={clockDate} selected={eventId} onRetry={live.retry}
                  onKind={toggleKind} onSelect={pickEvent} />
                {families.drawer}
              </Suspense>
              </ErrorBoundary>
            )}
            {drawer === "satellites" && (
              <ErrorBoundary part="The satellites" remedy={RELOAD_LAYERS}>
              <Suspense fallback={<p className="drawer-note">Loading the satellites…</p>}>
                <SatelliteList tracked={fleet.tracked} missing={fleet.missing} at={clockDate} selected={selectedNorad} onSelect={(n) => openSatellite(n, true)}>
                  <CatalogueSwitches view={catalogue} at={clockDate} now={new Date()} onOpen={(feed, norad) => openObject(feed, norad, true)} />
                </SatelliteList>
              </Suspense>
              </ErrorBoundary>
            )}
            {drawer === "places" && (
              <ErrorBoundary part="The places" remedy={RELOAD_LAYERS}>
              <Suspense fallback={<p className="drawer-note">Loading the places…</p>}>
                <PlaceFinder current={place} openSight={openSightId} onPick={handlePick} onSight={openSight} />
              </Suspense>
              </ErrorBoundary>
            )}
          </section>
        )}
      </div>
      {failure && <div className="error-box overlay" role="alert">This page could not load its data: {failure}</div>}
      {chooser && (
        <Chooser key={`${chooser.x},${chooser.y}`} hits={chooser.hits} x={chooser.x} y={chooser.y} onClose={dismissChooser}
          onChoose={(h) => { setChooser(null); openHit(h); }} />
      )}
      {/* Keyed by the card shown, so a card that failed does not keep the next one from showing. */}
      <ErrorBoundary key={cardId ?? "none"} part="The card" remedy={RELOAD_IT}><Suspense fallback={null}>
      {current?.kind === "satellite" && satRecord && (
        <SatelliteSlot {...common} record={satRecord} t={satTracked} placeName={place.mine ? "your location" : place.name}
          riding={ride.riding === satRecord.norad} enabled={imagery.enabled}
          onRide={(on) => (on ? ride.start(satRecord.norad) : ride.stop())} onBeneath={() => seeBeneath(satTracked)} onLayers={setLayers}
          onOrbit={satTracked && canRideOrbit(satTracked, clockDate) ? () => rideOrbit(satTracked) : null} />
      )}
      {current?.kind === "object" && objectRecord && objectLoaded && (
        <ObjectCard key={`${objectLoaded.feed}-${objectRecord.norad}`} object={objectRecord} loaded={objectLoaded} at={clockDate} now={new Date()}
          follow={{ state: follow.state, onFollow: (on) => (on ? follow.start(objectRecord) : letGo(objectRecord)) }}
          onBack={common.onBack} onClose={() => { if (follow.state) letGo(objectRecord); common.onClose(); }} />
      )}
      {current?.kind === "event" && selectedEvent && (
        <EventSlot {...common} event={selectedEvent} seeText={seeSentence(selectedEvent, orbitPlan(selectedEvent, layerIds, Date.now()))}
          onSee={() => seeFromOrbit(selectedEvent)} onSatellite={(n) => openSatellite(n, true)}
          evidence={families.evidenceFor(selectedEvent, pair.burn.kind === "done" ? { burnedKm2: burnedKm2(pair.burn.area.counts, pair.burn.regionKm2), boxKm2: pair.burn.regionKm2 } : null)}
          pair={pair} scene={sceneView} sceneAsked={sceneAsked} onSceneAsk={askScene} onSceneFly={flyToEventPicture}
          onSceneMoment={holdEventPicture} onSceneMode={chooseEventMode} onPairMode={setPairMode} />
      )}
      {families.card}
      {ships.card}
      {jobs.cards}
      {current?.kind === "point" && (
        <PointSlot {...common} place={place} elevation={elevation} overlay={key?.here ?? null} scene={sceneView} sceneAsked={sceneAsked}
          onSight={openSight} onSceneAsk={askScene} onSceneFly={() => sceneFound && seeScene(sceneFound)}
          onSceneMoment={() => sceneFound && holdAt(sceneFound.scene.taken.getTime(), [])} onSceneMode={setSceneMode} onSatellite={(n) => openSatellite(n, true)}
          watching={<WatchingSection latDeg={place.lat} lonDeg={place.lon} at={clockDate} view={catalogue} onOpen={(feed, norad) => openObject(feed, norad, true)}
            {...jobs.watching} />} />
      )}
      </Suspense></ErrorBoundary>
      <div className="hud-foot">
        {welcomed && <Welcome story={story} speed={playing ? speed : 0} onTour={() => openSight(firstStop())} onPlace={handlePick} onEvents={openEventsList}
          onStory={(s) => (canPlay(s) ? playStory(s) : takeStory(s))} onDismiss={() => { setStory(null); endFirstVisit(); focusGlobe(); }} />}
        {offered && <Invitation story={offered} now={Date.now()} onTake={() => takeStory(offered)} onDismiss={() => dismissStory(offered)}
          onPlay={canPlay(offered) ? () => playStory(offered) : undefined} />}
        <div className="hud-corner">
          <NowShowing layer={showing} shown={showing ? imagery.shown[showing.id] ?? null : null}
            loading={showing ? imagery.loading[showing.id] ?? null : null} clockMs={clockMs} paint={painted} onOpenLayers={() => showDrawer("layers")}
            lookText={lookText}>
            <PairKey viewer={viewer} view={pair} active={!drawer} />
            <SceneKey viewer={viewer} view={scene} active={!drawer} />
            {key && (
              <LayerKey viewer={viewer} layer={key.layer} views={key.views} keyLoading={key.keyLoading} palette={key.palette} day={key.day}
                parts={key.parts} dayLabel={key.dayLabel} dayText={key.dayText} failing={key.failing} active={!drawer} onOpenLayers={() => showDrawer("layers")} />
            )}
            {wind.plate}
            {ships.plate}
            {jobs.plates}
          </NowShowing>
        </div>
        {/* Cesium writes the imagery's credits here; they stay on screen while a drawer hides the corner above. */}
        <div ref={credits} className="credits" />
      </div>
      <div className="zoom-plates" role="group" aria-label="Zoom">
        <button type="button" className="tile-button icon-only" onClick={() => zoom(1)} aria-label="Zoom in"><Icon name="plus" size={18} /></button>
        <button type="button" className="tile-button icon-only" onClick={() => zoom(-1)} aria-label="Zoom out"><Icon name="minus" size={18} /></button>
        <button type="button" className="tile-button tilt-button" aria-pressed={tilted} onClick={() => viewer && tiltView(viewer, !tilted, reduceMotion ? 0 : TILT_S)}
          title="Look across the ground to see mountains in 3D">3D</button>
      </div>
      <Clock at={clockDate} window={clockWindow} withdrawAt={fleet.withdrawAt} withdrawBefore={fleet.withdrawBefore} speed={speed} playing={playing}
        familyNote={emptySentence(emptyAt([...families.spans, ...(wind.span ? [wind.span] : []), ...(ships.span ? [ships.span] : []), ...jobs.spans, ...frameSpans], clockDate.getTime()))}
        onPlay={handlePlay} onSpeed={handleSpeed} onNow={() => setClock(new Date())} onScrub={setClock} onStepDay={stepDay} />
    </div>
  );
}
