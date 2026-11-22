// The perimeters family on the globe page (fusion phase 4, stage 2): nothing at landing; its code and file arrive the
// first time the Events drawer opens with perimeters on, a wildfire's card opens, or a link names a perimeter. A
// perimeter that matches an EONET wildfire (events/match.ts) is told inside that wildfire's card and drawn under its
// mark; the rest get marks and cards of their own.

import { createElement, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CesiumWidget } from "@cesium/engine";
import { matchFire, matchPerimeter } from "../events/match";
import type { EarthEvent } from "../events/types";
import { FamilyDrawerStub, FamilyUnavailable } from "../families/Fallback";
import { perimeterSpan } from "../families/familySpans";
import { useLazyFamily } from "../families/useLazyFamily";
import type { FamilySpan } from "../feeds/spans";
import type { Nearable } from "../globe/picking";
import type { Perimeter } from "./perimeter";

type Family = typeof import("./perimetersFamily");

export interface PerimetersView {
  drawer: ReactNode;
  card: ReactNode | null;
  layers: readonly Nearable[];
  openHit: (id: string) => void;
  perimeterOf: (id: string) => Perimeter | null | undefined;
  /** The section a wildfire's card gains when a perimeter matches it, or null. */
  evidenceFor: (eventId: string, measured: { burnedKm2: number; boxKm2: number } | null) => ReactNode | null;
  span: FamilySpan | null;
}

type Options = {
  drawerOpen: boolean;
  visible: boolean;
  selected: string | null;
  /** A wildfire's card is open: its perimeter, if any, is wanted. */
  wildfireOpen: boolean;
  events: readonly EarthEvent[];
  now: Date;
  at: Date;
  onOpen: (p: Perimeter) => void;
  onBack: (() => void) | null;
  onClose: () => void;
};

const NO_LAYERS: readonly Nearable[] = [];

/** Each perimeter's EONET wildfire, if one matches. */
function matchAll(perimeters: readonly Perimeter[], events: readonly EarthEvent[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of perimeters) {
    const id = p.rings.length > 0 ? matchPerimeter(p.rings, events) : matchFire({ lon: p.centre[0], lat: p.centre[1] }, events);
    if (id) out.set(p.id, id);
  }
  return out;
}

export function usePerimeters(viewer: CesiumWidget | null, o: Options): PerimetersView {
  const { drawerOpen, visible, selected, wildfireOpen, events, now, at, onOpen, onBack, onClose } = o;
  const [on, setOn] = useState(true);
  const [layer, setLayer] = useState<ReturnType<Family["addPerimeters"]> | null>(null);
  const { module: family, load, asked, retry } = useLazyFamily((drawerOpen && on) || selected !== null || wildfireOpen,
    () => import("./perimetersFamily"), (f, signal) => f.loadPerimeters(signal));
  const data = load.state === "ready" ? load.data : null;
  const matches = useMemo(() => (data ? matchAll(data.perimeters, events) : new Map<string, string>()), [data, events]);
  // The matched set changes as the events arrive; the layer hides those marks without being rebuilt.
  const matchedKey = [...matches.keys()].sort().join(",");
  const matched = useMemo(() => new Set(matchedKey ? matchedKey.split(",") : []), [matchedKey]);
  useEffect(() => {
    if (!viewer || !family || !data || !on) return;
    const l = family.addPerimeters(viewer, data.perimeters, data.file.trueAt.getTime());
    setLayer(l);
    return () => { l.stop(); setLayer(null); };
  }, [viewer, family, data, on]);
  useEffect(() => { layer?.setMatched(matched); }, [layer, matched]);
  useEffect(() => { layer?.setVisible(visible); }, [layer, visible]);
  useEffect(() => { layer?.highlight(selected); }, [layer, selected]);

  const byId = useMemo(() => new Map((data?.perimeters ?? []).map((p) => [p.id, p])), [data]);
  const byEvent = useMemo(() => {
    const out = new Map<string, Perimeter[]>();
    for (const [pid, eid] of matches) { const p = byId.get(pid); if (p) out.set(eid, [...(out.get(eid) ?? []), p]); }
    return out;
  }, [matches, byId]);
  const openHit = useCallback((id: string) => { const p = byId.get(id.replace(/^perimeter-/, "")); if (p) onOpen(p); }, [byId, onOpen]);
  const perimeterOf = useCallback((id: string) => (data ? byId.get(id) ?? null : undefined), [data, byId]);
  const evidenceFor = useCallback((eventId: string, measured: { burnedKm2: number; boxKm2: number } | null) => {
    const found = byEvent.get(eventId);
    return family && found ? createElement(family.PerimeterSection, { perimeters: found, measured }) : null;
  }, [byEvent, family]);

  const listLoad = !on ? { state: "off" as const }
    : data ? { state: "ready" as const, perimeters: data.perimeters, trueAt: data.file.trueAt, partial: data.file.partial, matched }
      : load.state === "failed" ? load : { state: "loading" as const };
  const drawer = family
    ? createElement(family.PerimeterList, { on, load: listLoad, at, now, selected, onSwitch: setOn, onRetry: retry, onSelect: onOpen })
    : asked && drawerOpen
      ? createElement(FamilyDrawerStub, { id: "events-perimeters", title: "Mapped perimeters", load: load.state === "failed" ? load : { state: "loading" as const }, onRetry: retry })
      : null;
  const shown = selected !== null ? byId.get(selected) ?? null : null;
  const card = family && data && shown
    ? createElement(family.PerimeterCard, { key: shown.id, perimeter: shown, file: data.file, now, onBack, onClose,
      wildfire: (() => { const eid = matches.get(shown.id); return eid ? events.find((e) => e.id === eid)?.title ?? null : null; })() })
    : selected !== null && load.state === "failed"
      ? createElement(FamilyUnavailable, { kicker: "Fire perimeter", message: load.message, onRetry: retry, onBack, onClose })
      : null;
  const layers = useMemo(() => (layer ? [layer] : NO_LAYERS), [layer]);
  const span = useMemo(() => (on && data ? perimeterSpan(data.file.trueAt.getTime()) : null), [on, data]);
  return { drawer, card, layers, openHit, perimeterOf, evidenceFor, span };
}
