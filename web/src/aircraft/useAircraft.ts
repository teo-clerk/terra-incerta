// The still picture of air traffic on the globe page (fusion phase 7, stage 4): nothing at landing; its code and file
// (from this site: no new host) arrive the first time its switch is turned on, or an aircraft's link is opened. Then
// each aircraft is drawn where the scan heard it, for three hours, fading, with a plate. A click on one opens its card.

import { createElement, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CesiumWidget } from "@cesium/engine";
import { useLazyFamily } from "../families/useLazyFamily";
import { FamilyUnavailable } from "../families/Fallback";
import type { FamilySpan } from "../feeds/spans";
import type { Nearable, ScreenPoint } from "../globe/picking";
import type { Plane } from "./file";
import type { AircraftDrawn, AircraftLayer } from "./layer";

export type AircraftState = "off" | "loading" | "ready" | "failed";

export interface AircraftView {
  state: AircraftState;
  plate: ReactNode | null;
  span: FamilySpan | null;
  retry: () => void;
  card: ReactNode | null;
  /** For the click test: the aircraft drawn (none while off). */
  layers: readonly Nearable[];
  /** Opens the aircraft a click landed on; false if the hit is not one. */
  openHit: (hit: ScreenPoint) => boolean;
  /** A link's aircraft: undefined until the file is in, null if it does not list it. */
  planeOf: (id: string) => Plane | null | undefined;
  drawn: () => AircraftDrawn | null;
}

type Options = {
  on: boolean;
  atMs: number;
  onOpenLayers: () => void;
  selected: string | null;
  open: (id: string) => void;
  /** From a card opened while the picture is off (Back, or history): turns it on. */
  onTurnOn: () => void;
  onBack: (() => void) | null;
  onClose: () => void;
};

export const AIRCRAFT_STATUS: Record<AircraftState, string> = {
  off: "", ready: "", loading: "Loading the aircraft…", failed: "The aircraft did not load.",
};
const AIR_HIT = /^air-(~?[0-9a-f]{6})$/;
const chunk = () => import("./aircraftFamily");
const NOW_EVERY_MS = 60_000;

export function useAircraft(viewer: CesiumWidget | null, o: Options): AircraftView {
  const { on, atMs, onOpenLayers, selected, open, onTurnOn, onBack, onClose } = o;
  const wanted = on || selected !== null;
  const { module: family, load, retry } = useLazyFamily(wanted, chunk, (f, signal) => f.loadAircraft(signal));
  const data = load.state === "ready" ? load.data : null;
  const [layer, setLayer] = useState<AircraftLayer | null>(null);
  useEffect(() => {
    if (!viewer || !family || !data || !on) return;
    const l = family.addAircraft(viewer, data);
    setLayer(l);
    return () => { l.stop(); setLayer(null); };
  }, [viewer, family, data, on]);
  const [wallMs, setWallMs] = useState(() => Date.now());
  useEffect(() => {
    if (!wanted) return;
    setWallMs(Date.now());
    const id = window.setInterval(() => setWallMs(Date.now()), NOW_EVERY_MS);
    return () => window.clearInterval(id);
  }, [wanted]);
  const nowMs = Math.max(wallMs, Date.now());
  useEffect(() => { layer?.setTime(atMs, nowMs); }, [layer, atMs, nowMs]);
  useEffect(() => { layer?.highlight(selected); }, [layer, selected]);

  const state: AircraftState = !on ? "off" : data ? "ready" : load.state === "failed" ? "failed" : "loading";
  const span = useMemo(() => (on && family && data ? family.aircraftSpan(data.scanMs) : null), [on, family, data]);
  const plate = !on ? null : family && data
    ? createElement(family.AircraftPlate, { aircraft: data, atMs, now: new Date(nowMs), onOpenLayers })
    : createElement("section", { className: "plate key-plate", "aria-label": "Key for the aircraft" },
      createElement("button", { type: "button", className: "key-head link-button", onClick: onOpenLayers }, "Aircraft"),
      createElement("span", { className: "plate-when" }, AIRCRAFT_STATUS[state]));
  const layers = useMemo(() => (layer ? [layer] : []), [layer]);
  const openHit = useCallback((hit: ScreenPoint) => {
    const m = hit.kind === "aircraft" ? AIR_HIT.exec(hit.id) : null;
    if (m) open(m[1]);
    return m !== null;
  }, [open]);
  const byId = useMemo(() => (data ? new Map(data.planes.map((p) => [p.id, p])) : null), [data]);
  const planeOf = useCallback((id: string) => (byId ? byId.get(id) ?? null : undefined), [byId]);
  const drawn = useCallback(() => layer?.drawn() ?? null, [layer]);
  const card = selected === null ? null
    : family && data ? createElement(family.AircraftCard, { key: selected, id: selected, aircraft: data, plane: byId?.get(selected) ?? null, on, now: new Date(nowMs), onTurnOn, onBack, onClose })
    : load.state === "failed" ? createElement(FamilyUnavailable, { kicker: "Aircraft", message: load.message, onRetry: retry, onBack, onClose })
    : null;
  return { state, plate, span, retry, card, layers, openHit, planeOf, drawn };
}
