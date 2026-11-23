// Finland's road cameras on the globe page (fusion phase 8, stage 2): nothing at landing; their code and list (from
// this site: no new host) arrive the first time their switch is turned on, or a camera's link is opened. A click on
// one opens its card, which alone asks Digitraffic for a picture.

import { createElement, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CesiumWidget } from "@cesium/engine";
import { useLazyFamily } from "../families/useLazyFamily";
import { FamilyUnavailable } from "../families/Fallback";
import type { Nearable, ScreenPoint } from "../globe/picking";
import type { Camera } from "./file";
import type { CamerasDrawn, CamerasLayer } from "./layer";

export type CamerasState = "off" | "loading" | "ready" | "failed";

/** The nearest camera to a place, for the point card's "What is watching this place?". */
export interface CameraNearby {
  id: string;
  words: string;
  lat: number;
  lon: number;
}

export interface CamerasView {
  state: CamerasState;
  plate: ReactNode | null;
  retry: () => void;
  card: ReactNode | null;
  layers: readonly Nearable[];
  openHit: (hit: ScreenPoint) => boolean;
  /** A link's camera: undefined until the list is in, null if it does not list it. */
  cameraOf: (id: string) => Camera | null | undefined;
  /** The nearest camera within 15 km of a place, while the list is in; by the clicked place, never the visitor's. */
  nearest: (lat: number, lon: number) => CameraNearby | null;
  drawn: () => CamerasDrawn | null;
}

type Options = {
  on: boolean;
  /** A shared link's camera: its card waits for a press before asking Digitraffic. */
  linked: string | null;
  onOpenLayers: () => void;
  selected: string | null;
  open: (id: string) => void;
  onTurnOn: () => void;
  onBack: (() => void) | null;
  onClose: () => void;
};

export const CAMERAS_STATUS: Record<CamerasState, string> = {
  off: "", ready: "", loading: "Loading the road cameras…", failed: "The road cameras did not load.",
};
const CAM_HIT = /^cam-(C\d{5})$/;
const chunk = () => import("./camerasFamily");
const NOW_EVERY_MS = 60_000;

export function useCameras(viewer: CesiumWidget | null, o: Options): CamerasView {
  const { on, linked, onOpenLayers, selected, open, onTurnOn, onBack, onClose } = o;
  const wanted = on || selected !== null;
  const { module: family, load, retry } = useLazyFamily(wanted, chunk, (f, signal) => f.loadCameras(signal));
  const data = load.state === "ready" ? load.data : null;
  const [layer, setLayer] = useState<CamerasLayer | null>(null);
  useEffect(() => {
    if (!viewer || !family || !data || !on) return;
    const l = family.addCameras(viewer, data);
    setLayer(l);
    return () => { l.stop(); setLayer(null); };
  }, [viewer, family, data, on]);
  useEffect(() => { layer?.highlight(selected); }, [layer, selected]);
  // The card's "minutes ago" moves with the wall clock while a card is open (the picture itself is never asked again).
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (selected === null) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), NOW_EVERY_MS);
    return () => window.clearInterval(id);
  }, [selected]);

  const state: CamerasState = !on ? "off" : data ? "ready" : load.state === "failed" ? "failed" : "loading";
  const plate = !on ? null : family && data
    ? createElement(family.CamerasPlate, { cameras: data, onOpenLayers })
    : createElement("section", { className: "plate key-plate", "aria-label": "Key for the road cameras" },
      createElement("button", { type: "button", className: "key-head link-button", onClick: onOpenLayers }, "Road cameras"),
      createElement("span", { className: "plate-when" }, CAMERAS_STATUS[state]));
  const layers = useMemo(() => (layer ? [layer] : []), [layer]);
  const openHit = useCallback((hit: ScreenPoint) => {
    const m = hit.kind === "camera" ? CAM_HIT.exec(hit.id) : null;
    if (m) open(m[1]);
    return m !== null;
  }, [open]);
  const byId = useMemo(() => (data ? new Map(data.cameras.map((c) => [c.id, c])) : null), [data]);
  const cameraOf = useCallback((id: string) => (byId ? byId.get(id) ?? null : undefined), [byId]);
  const nearest = useCallback((lat: number, lon: number): CameraNearby | null => {
    if (!family || !data) return null;
    const near = family.nearestCamera(data.cameras, lat, lon);
    return near ? { id: near.camera.id, words: family.nearbyWords(near), lat: near.camera.lat, lon: near.camera.lon } : null;
  }, [family, data]);
  const drawn = useCallback(() => layer?.drawn() ?? null, [layer]);
  const card = selected === null ? null
    : family && data ? createElement(family.CameraCard, { key: selected, id: selected, cameras: data, camera: byId?.get(selected) ?? null, on, waitForPress: selected === linked, now: new Date(nowMs), onTurnOn, onBack, onClose })
    : load.state === "failed" ? createElement(FamilyUnavailable, { kicker: "Road camera", message: load.message, onRetry: retry, onBack, onClose })
    : null;
  return { state, plate, retry, card, layers, openHit, cameraOf, nearest, drawn };
}
