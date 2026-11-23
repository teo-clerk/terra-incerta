// The interference map on the globe page (fusion phase 7, stage 4): nothing at landing; its code and file (from this
// site: no new host) arrive the first time its switch is turned on, or a cell's link is opened. Then its cells are
// drawn for six hours after the scan, fading, with a plate. A click on the ground inside a red or amber cell opens
// that cell's card; anywhere else, the place's.

import { createElement, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CesiumWidget } from "@cesium/engine";
import { useLazyFamily } from "../families/useLazyFamily";
import { FamilyUnavailable } from "../families/Fallback";
import type { FamilySpan } from "../feeds/spans";
import { formatTime } from "../lib/format";
import type { NavigationHere } from "../watching/WatchingBody";
import type { GnssCell } from "./file";
import type { GnssDrawn, GnssLayer } from "./layer";

export type GnssState = "off" | "loading" | "ready" | "failed";

export interface GnssView {
  state: GnssState;
  plate: ReactNode | null;
  span: FamilySpan | null;
  retry: () => void;
  card: ReactNode | null;
  /** The red or amber cell a ground click at a place opens, if the map is drawn there now. */
  openableAt: (lat: number, lon: number) => GnssCell | null;
  /** The cell under a place while the map is on and drawn (any band), for the point card. */
  cellAt: (lat: number, lon: number) => GnssCell | null;
  drawn: () => GnssDrawn | null;
  /** A link's cell: undefined until the file is in, null if it does not list it. */
  cellOf: (id: string) => GnssCell | null | undefined;
  /** For the point card's Galileo line: a red or amber cell under the place, drawn at the clock's time. */
  navigationAt: (lat: number, lon: number) => NavigationHere | null;
}

export interface CellSelection {
  id: string;
  /** Where it was clicked; null from a link (its middle is used). */
  at: { lat: number; lon: number } | null;
}

type Options = {
  on: boolean;
  atMs: number;
  onOpenLayers: () => void;
  selected: CellSelection | null;
  onPlace: (lat: number, lon: number) => void;
  /** From a card opened while the map is off (Back, or history): turns it on. */
  onTurnOn: () => void;
  onBack: (() => void) | null;
  onClose: () => void;
};

export const GNSS_STATUS: Record<GnssState, string> = {
  off: "", ready: "", loading: "Loading the navigation map…", failed: "The navigation map did not load.",
};
const chunk = () => import("./gnssFamily");
/** While the map is wanted, "now" moves on this often even with the clock paused: the fade and the age follow it. */
const NOW_EVERY_MS = 60_000;

export function useGnss(viewer: CesiumWidget | null, o: Options): GnssView {
  const { on, atMs, onOpenLayers, selected, onPlace, onTurnOn, onBack, onClose } = o;
  const wanted = on || selected !== null;
  const { module: family, load, retry } = useLazyFamily(wanted, chunk, (f, signal) => f.loadGnss(signal));
  const data = load.state === "ready" ? load.data : null;
  const [layer, setLayer] = useState<GnssLayer | null>(null);
  /** The cells could not be laid on the globe (Cesium refused them): said as a failure, never thrown into the page. */
  const [unbuilt, setUnbuilt] = useState(false);
  useEffect(() => {
    if (!viewer || !family || !data || !on) return;
    let l: GnssLayer;
    try {
      l = family.addGnss(viewer, data);
    } catch {
      setUnbuilt(true);
      return;
    }
    setUnbuilt(false);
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
  useEffect(() => { layer?.highlight(selected?.id ?? null); }, [layer, selected?.id]);

  const state: GnssState = !on ? "off" : unbuilt || load.state === "failed" ? "failed" : data ? "ready" : "loading";
  const span = useMemo(() => (on && family && data ? family.gnssSpan(data.scanMs) : null), [on, family, data]);
  const plate = !on ? null : family && data
    ? createElement(family.GnssPlate, { gnss: data, atMs, now: new Date(nowMs), onOpenLayers })
    : createElement("section", { className: "plate key-plate", "aria-label": "Key for navigation reported by aircraft" },
      createElement("button", { type: "button", className: "key-head link-button", onClick: onOpenLayers }, "Navigation reported by aircraft"),
      createElement("span", { className: "plate-when" }, GNSS_STATUS[state]));
  // Worked out from the clock during render, as the plate is: the layer learns the time only after it.
  const cellAt = useCallback((lat: number, lon: number) => (on && family && data ? family.cellAtTime(data, lat, lon, atMs, nowMs) : null),
    [on, family, data, atMs, nowMs]);
  const openableAt = useCallback((lat: number, lon: number) => {
    const cell = cellAt(lat, lon);
    return cell && family?.isOpenable(cell) ? cell : null;
  }, [cellAt, family]);
  const drawn = useCallback(() => layer?.drawn() ?? null, [layer]);
  const cellOf = useCallback((id: string) => (data ? data.records.cells.find((c) => c.id === id) ?? null : undefined), [data]);
  const navigationAt = useCallback((lat: number, lon: number): NavigationHere | null => {
    const c = openableAt(lat, lon);
    if (!c || c.level === "low" || !data) return null;
    return { id: c.id, level: c.level, aircraft: c.aircraft, degraded: c.degraded, when: `${formatTime(new Date(data.scanMs))} UTC` };
  }, [openableAt, data]);

  const cell = selected && data ? data.records.cells.find((c) => c.id === selected.id) ?? null : null;
  const place = useCallback(() => {
    const at = selected?.at ?? (cell ? { lat: cell.lat, lon: cell.lon } : null);
    if (at) onPlace(at.lat, at.lon);
  }, [selected?.at, cell, onPlace]);
  const card = !selected ? null
    : family && data ? createElement(family.GnssCard, { key: selected.id, id: selected.id, gnss: data, cell, on, atMs, now: new Date(nowMs), onPlace: place, onTurnOn, onBack, onClose })
    : load.state === "failed" ? createElement(FamilyUnavailable, { kicker: "Navigation reported by aircraft", message: load.message, onRetry: retry, onBack, onClose })
    : null;
  return { state, plate, span, retry, card, openableAt, cellAt, drawn, cellOf, navigationAt };
}
