// The globe page's families drawn from the scheduled jobs' files (fusion phases 7 and 8): the still picture of
// aircraft and the interference map, both from one scan, and Finland's road cameras' list. Their files are this
// site's, so a link to any of them turns its family on. Their switches, cards, plates, spans, links and the point
// card's lines are kept here, so the page itself stays one screen of wiring.

import { useCallback, useMemo, useState, type ReactNode } from "react";
import type { CesiumWidget } from "@cesium/engine";
import { useAircraft, type AircraftView } from "../aircraft/useAircraft";
import { inFinland } from "../cameras/finland";
import { useCameras, type CameraNearby, type CamerasView } from "../cameras/useCameras";
import type { FamilySpan } from "../feeds/spans";
import { useGnss, type GnssView } from "../gnss/useGnss";
import type { Place } from "../place/PlaceFinder";
import type { NavigationHere } from "../watching/WatchingBody";
import type { Nearable, ScreenPoint } from "./picking";
import type { Selection } from "./selection";

type Options = {
  link: Selection | null;
  current: Selection | undefined | null;
  atMs: number;
  onOpenLayers: () => void;
  cardToFront: () => void;
  openSelection: (sel: Selection) => void;
  openPoint: (p: Place) => void;
  nameOf: (lat: number, lon: number) => string;
  onBack: (() => void) | null;
  onClose: () => void;
};

type Row<S> = { on: boolean; state: S; onToggle: (on: boolean) => void; onRetry: () => void };

/** Where a link to one of these families lands, and from how high. */
export interface JobTarget {
  lon: number;
  lat: number;
  heightM: number;
}

/** The point card's lines from these families, for a place. */
export interface JobWatching {
  navigation: NavigationHere | null;
  onOpenCell: (id: string) => void;
  camera: CameraNearby | null;
  onOpenCamera: (id: string) => void;
  /** Offered for a place in Finland while the road cameras are off: turns them on. */
  onCamerasOn?: () => void;
}

export interface JobFamilies {
  aircraft: AircraftView;
  gnss: GnssView;
  cameras: CamerasView;
  /** The Layers drawer's rows. */
  rows: {
    aircraft: Row<AircraftView["state"]>;
    gnss: Row<GnssView["state"]>;
    cameras: Row<CamerasView["state"]>;
  };
  /** For the click test: the marks drawn (aircraft and cameras). */
  layers: readonly Nearable[];
  openHit: (hit: ScreenPoint) => boolean;
  /** The page's link's target: undefined while its file is coming, null if it does not list it (or is not one of these). */
  linkTarget: JobTarget | null | undefined;
  openCell: (id: string, at: { lat: number; lon: number }) => void;
  /** The point card's lines for the open point. */
  watching: JobWatching;
  cards: ReactNode;
  plates: ReactNode;
  spans: FamilySpan[];
}

/** A link to a cell, an aircraft or a road camera: each waits for its family's file before it lands. */
export const isJobLink = (sel: Selection | null): boolean => sel?.kind === "cell" || sel?.kind === "aircraft" || sel?.kind === "camera";

const CELL_FLY_HEIGHT_M = 1.2e6;
const CAMERA_FLY_HEIGHT_M = 6e4;
const at = (p: { lon: number; lat: number } | null | undefined, heightM: number): JobTarget | null | undefined =>
  (p ? { lon: p.lon, lat: p.lat, heightM } : p);

export function useJobFamilies(viewer: CesiumWidget | null, o: Options): JobFamilies {
  const { link, current, atMs, onOpenLayers, cardToFront, openSelection, openPoint, nameOf, onBack, onClose } = o;
  const [aircraftOn, setAircraftOn] = useState(() => link?.kind === "aircraft");
  const [gnssOn, setGnssOn] = useState(() => link?.kind === "cell");
  const [camerasOn, setCamerasOn] = useState(() => link?.kind === "camera");
  const openPlane = useCallback((id: string) => { cardToFront(); openSelection({ kind: "aircraft", id }); }, [cardToFront, openSelection]);
  const openCell = useCallback((id: string, where: { lat: number; lon: number }) => { cardToFront(); openSelection({ kind: "cell", id, at: where }); }, [cardToFront, openSelection]);
  const openCamera = useCallback((id: string) => { cardToFront(); openSelection({ kind: "camera", id }); }, [cardToFront, openSelection]);
  const onPlace = useCallback((lat: number, lon: number) => openPoint({ lat, lon, name: nameOf(lat, lon) }), [openPoint, nameOf]);
  const turnAircraftOn = useCallback(() => setAircraftOn(true), []);
  const turnGnssOn = useCallback(() => setGnssOn(true), []);
  const turnCamerasOn = useCallback(() => setCamerasOn(true), []);
  const aircraft = useAircraft(viewer, { on: aircraftOn, atMs, onOpenLayers, selected: current?.kind === "aircraft" ? current.id : null,
    open: openPlane, onTurnOn: turnAircraftOn, onBack, onClose });
  const gnss = useGnss(viewer, { on: gnssOn, atMs, onOpenLayers, selected: current?.kind === "cell" ? current : null, onPlace,
    onTurnOn: turnGnssOn, onBack, onClose });
  const cameras = useCameras(viewer, { on: camerasOn, linked: link?.kind === "camera" ? link.id : null, onOpenLayers, selected: current?.kind === "camera" ? current.id : null,
    open: openCamera, onTurnOn: turnCamerasOn, onBack, onClose });

  const layers = useMemo(() => [...aircraft.layers, ...cameras.layers], [aircraft.layers, cameras.layers]);
  const { openHit: aircraftHit } = aircraft;
  const { openHit: cameraHit, cameraOf, nearest } = cameras;
  const { cellOf, navigationAt } = gnss;
  const { planeOf } = aircraft;
  const openHit = useCallback((h: ScreenPoint) => aircraftHit(h) || cameraHit(h), [aircraftHit, cameraHit]);
  // The same object until the record or the link changes, so the page's landing effect does not run each render.
  const linkTarget = useMemo((): JobTarget | null | undefined => {
    if (link?.kind === "cell") return at(cellOf(link.id), CELL_FLY_HEIGHT_M);
    if (link?.kind === "aircraft") return at(planeOf(link.id), CELL_FLY_HEIGHT_M);
    if (link?.kind === "camera") return at(cameraOf(link.id), CAMERA_FLY_HEIGHT_M);
    return null;
  }, [link, cellOf, planeOf, cameraOf]);
  // The open point's lines: the nearest camera is looked for once per point and list, not on every clock tick.
  const point = current?.kind === "point" ? current.place : null;
  const lat = point?.lat ?? NaN;
  const lon = point?.lon ?? NaN;
  const camera = useMemo(() => (point ? nearest(lat, lon) : null), [point, lat, lon, nearest]);
  const onOpenCellHere = useCallback((id: string) => openCell(id, { lat, lon }), [openCell, lat, lon]);
  const watching: JobWatching = {
    navigation: point ? navigationAt(lat, lon) : null,
    onOpenCell: onOpenCellHere,
    camera,
    onOpenCamera: openCamera,
    onCamerasOn: point && !camerasOn && inFinland(lat, lon) ? turnCamerasOn : undefined,
  };

  return {
    aircraft, gnss, cameras, openCell, layers, openHit, linkTarget, watching,
    rows: {
      aircraft: { on: aircraftOn, state: aircraft.state, onToggle: setAircraftOn, onRetry: aircraft.retry },
      gnss: { on: gnssOn, state: gnss.state, onToggle: setGnssOn, onRetry: gnss.retry },
      cameras: { on: camerasOn, state: cameras.state, onToggle: setCamerasOn, onRetry: cameras.retry },
    },
    cards: <>{aircraft.card}{gnss.card}{cameras.card}</>,
    plates: <>{aircraft.plate}{gnss.plate}{cameras.plate}</>,
    spans: [aircraft.span, gnss.span].filter((s): s is FamilySpan => s !== null),
  };
}
