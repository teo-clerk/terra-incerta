// Tropical cyclones on the globe page (fusion phase 4, stages 4 and 5): nothing at landing; the code and the files
// arrive the first time the Events drawer opens with forecasts on, a storm's card opens, or a link names a cyclone. A
// cyclone that is an EONET storm (its name in the storm's title, within 500 km: events/match.ts) is told in that
// storm's card and drawn from its mark; the rest have marks and cards of their own.

import { createElement, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CesiumWidget } from "@cesium/engine";
import { matchStorm } from "../events/match";
import type { EarthEvent } from "../events/types";
import { FamilyDrawerStub, FamilyUnavailable } from "../families/Fallback";
import { cycloneSpan } from "../families/familySpans";
import { useLazyFamily } from "../families/useLazyFamily";
import type { FamilySpan } from "../feeds/spans";
import type { Nearable } from "../globe/picking";
import type { Cyclone, CycloneSource } from "./cyclone";

type Family = typeof import("./cyclonesFamily");

export interface CyclonesView {
  drawer: ReactNode;
  card: ReactNode | null;
  layers: readonly Nearable[];
  openHit: (id: string) => void;
  cycloneOf: (id: string) => Cyclone | null | undefined;
  evidenceFor: (eventId: string) => ReactNode | null;
  span: FamilySpan | null;
}

type Options = {
  drawerOpen: boolean;
  visible: boolean;
  selected: string | null;
  stormOpen: boolean;
  events: readonly EarthEvent[];
  now: Date;
  at: Date;
  onOpen: (c: Cyclone) => void;
  onBack: (() => void) | null;
  onClose: () => void;
};

const NO_LAYERS: readonly Nearable[] = [];

function matchAll(cyclones: readonly Cyclone[], events: readonly EarthEvent[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const c of cyclones) {
    const last = c.track.at(-1) ?? { lat: c.lat, lon: c.lon };
    const id = matchStorm({ name: c.name, lat: last.lat, lon: last.lon }, events);
    if (id) out.set(c.id, id);
  }
  return out;
}

export function useCyclones(viewer: CesiumWidget | null, o: Options): CyclonesView {
  const { drawerOpen, visible, selected, stormOpen, events, now, at, onOpen, onBack, onClose } = o;
  const [on, setOn] = useState(true);
  const [layer, setLayer] = useState<ReturnType<Family["addCyclones"]> | null>(null);
  const { module: family, load, asked, retry } = useLazyFamily((drawerOpen && on) || selected !== null || stormOpen,
    () => import("./cyclonesFamily"), (f, signal) => f.loadCyclones(signal));
  const data = load.state === "ready" ? load.data : null;
  const matches = useMemo(() => (data ? matchAll(data.cyclones, events) : new Map<string, string>()), [data, events]);
  const matchedKey = [...matches.keys()].sort().join(",");
  const matched = useMemo(() => new Set(matchedKey ? matchedKey.split(",") : []), [matchedKey]);
  const trueAt = useMemo(() => {
    const out: Partial<Record<CycloneSource, Date>> = {};
    for (const [s, f] of Object.entries(data?.files ?? {})) if (f) out[s as CycloneSource] = f.trueAt;
    return out;
  }, [data]);
  const partial = useMemo(() => {
    const out: Partial<Record<CycloneSource, readonly string[]>> = {};
    for (const [s, f] of Object.entries(data?.files ?? {})) if (f) out[s as CycloneSource] = f.partial;
    return out;
  }, [data]);
  useEffect(() => {
    if (!viewer || !family || !data || !on) return;
    const ms = Object.fromEntries(Object.entries(trueAt).map(([s, t]) => [s, t.getTime()]));
    const l = family.addCyclones(viewer, data.cyclones, ms);
    setLayer(l);
    return () => { l.stop(); setLayer(null); };
  }, [viewer, family, data, on, trueAt]);
  useEffect(() => { layer?.setMatched(matched); }, [layer, matched]);
  useEffect(() => { layer?.setVisible(visible); }, [layer, visible]);
  useEffect(() => { layer?.highlight(selected); }, [layer, selected]);

  const byId = useMemo(() => new Map((data?.cyclones ?? []).map((c) => [c.id, c])), [data]);
  const byEvent = useMemo(() => {
    const out = new Map<string, Cyclone>();
    for (const [cid, eid] of matches) { const c = byId.get(cid); if (c && (!out.has(eid) || c.source === "NHC")) out.set(eid, c); }
    return out;
  }, [matches, byId]);
  const openHit = useCallback((id: string) => { const c = byId.get(id.replace(/^cyclone-/, "")); if (c) onOpen(c); }, [byId, onOpen]);
  const cycloneOf = useCallback((id: string) => (data ? byId.get(id) ?? null : undefined), [data, byId]);
  const evidenceFor = useCallback((eventId: string) => {
    const found = byEvent.get(eventId);
    return family && found ? createElement(family.CycloneSection, { cyclone: found }) : null;
  }, [byEvent, family]);

  const listLoad = !on ? { state: "off" as const }
    : data ? { state: "ready" as const, cyclones: data.cyclones, trueAt, partial, matched, missing: data.missing }
      : load.state === "failed" ? load : { state: "loading" as const };
  const drawer = family
    ? createElement(family.CycloneList, { on, load: listLoad, at, now, selected, onSwitch: setOn, onRetry: retry, onSelect: onOpen })
    : asked && drawerOpen
      ? createElement(FamilyDrawerStub, { id: "events-cyclones", title: "Cyclone forecasts", load: load.state === "failed" ? load : { state: "loading" as const }, onRetry: retry })
      : null;
  const shown = selected !== null ? byId.get(selected) ?? null : null;
  const file = shown && data ? data.files[shown.source] : undefined;
  const card = family && shown && file
    ? createElement(family.CycloneCard, { key: shown.id, cyclone: shown, file, now, onBack, onClose })
    : selected !== null && load.state === "failed"
      ? createElement(FamilyUnavailable, { kicker: "Tropical cyclone", message: load.message, onRetry: retry, onBack, onClose })
      : shown && !file
        ? createElement(FamilyUnavailable, { kicker: "Tropical cyclone", message: "its forecast file is not loaded", onRetry: retry, onBack, onClose })
        : null;
  const layers = useMemo(() => (layer ? [layer] : NO_LAYERS), [layer]);
  const span = useMemo(() => (on && data
    ? cycloneSpan(data.cyclones.map((c) => ({ ...c, fileTrueAtMs: data.files[c.source]?.trueAt.getTime() ?? 0 }))) : null), [on, data]);
  return { drawer, card, layers, openHit, cycloneOf, evidenceFor, span };
}
