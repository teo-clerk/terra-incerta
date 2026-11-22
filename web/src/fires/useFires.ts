// FIRMS's fires on the globe page (fusion phase 4, stage 3): nothing at landing; the code and the file arrive the first
// time the Events drawer opens with detections on, a wildfire's card opens, or a link names a fire. A fire within
// 10 km of an EONET wildfire is told inside that wildfire's card; the rest are dots with cards of their own. A story
// (phase 6) asks for the file when its subject is a wildfire, and shows the dots while a chapter names them, over the
// visitor's own switch, which it leaves as it was.

import { createElement, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CesiumWidget } from "@cesium/engine";
import { matchFire } from "../events/match";
import type { EarthEvent } from "../events/types";
import { FamilyDrawerStub, FamilyUnavailable } from "../families/Fallback";
import { fireSpan } from "../families/familySpans";
import { useLazyFamily } from "../families/useLazyFamily";
import type { FamilySpan } from "../feeds/spans";
import type { Nearable } from "../globe/picking";
import type { Fire } from "./fire";

type Family = typeof import("./firesFamily");

/** Fires seen fewer times than this are not drawn: 1 draws them all (the frame gate passed, stage 3). */
export const MIN_DETECTIONS_DRAWN = 1;

export interface FiresView {
  drawer: ReactNode;
  card: ReactNode | null;
  layers: readonly Nearable[];
  openHit: (id: string) => void;
  fireOf: (id: string) => Fire | null | undefined;
  evidenceFor: (eventId: string) => ReactNode | null;
  span: FamilySpan | null;
  /** The file for a story's builder: its detections and the time it is true for, once asked for (``storyWants``). */
  storyFires: { trueAt: Date; fires: readonly Fire[] } | "loading" | "failed";
}

type Options = {
  drawerOpen: boolean;
  visible: boolean;
  selected: string | null;
  wildfireOpen: boolean;
  /** A story may tell of these fires: the file is fetched. */
  storyWants: boolean;
  /** A story's chapter shows them: drawn and visible, whatever the visitor's switch and the landing's reveal say. */
  storyShows: boolean;
  events: readonly EarthEvent[];
  now: Date;
  at: Date;
  nameOf: (lat: number, lon: number) => string;
  onOpen: (f: Fire) => void;
  onGround: (lat: number, lon: number) => void;
  onBack: (() => void) | null;
  onClose: () => void;
};

const NO_LAYERS: readonly Nearable[] = [];
/** A 1° bin, and its neighbours, around each wildfire: a fire outside them cannot be within 10 km of one. */
const bin = (lat: number, lon: number) => `${Math.floor(lat)}:${((Math.floor(lon) + 540) % 360) - 180}`;

function matchAll(fires: readonly Fire[], events: readonly EarthEvent[]): Map<string, string> {
  const near = new Set<string>();
  for (const e of events) {
    if (e.kind !== "fire") continue;
    const r = e.reports[e.reports.length - 1];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) near.add(bin(r.lat + dy, r.lon + dx));
  }
  const out = new Map<string, string>();
  if (near.size === 0) return out;
  for (const f of fires) {
    if (!near.has(bin(f.lat, f.lon))) continue;
    const id = matchFire(f, events);
    if (id) out.set(f.id, id);
  }
  return out;
}

export function useFires(viewer: CesiumWidget | null, o: Options): FiresView {
  const { drawerOpen, visible, selected, wildfireOpen, storyWants, storyShows, events, now, at, nameOf, onOpen, onGround, onBack, onClose } = o;
  const [on, setOn] = useState(true);
  const [layer, setLayer] = useState<ReturnType<Family["addFires"]> | null>(null);
  const { module: family, load, asked, retry } = useLazyFamily((drawerOpen && on) || selected !== null || wildfireOpen || storyWants || storyShows,
    () => import("./firesFamily"), (f, signal) => f.loadFires(signal));
  const data = load.state === "ready" ? load.data : null;
  const matches = useMemo(() => (data ? matchAll(data.fires, events) : new Map<string, string>()), [data, events]);
  const matchedKey = [...matches.keys()].sort().join(",");
  const matched = useMemo(() => new Set(matchedKey ? matchedKey.split(",") : []), [matchedKey]);
  // Matched fires stay drawn as dots too: the EONET mark says "a wildfire", the dots where it burned in the 24 hours.
  const drawn = on || storyShows;
  useEffect(() => {
    if (!viewer || !family || !data || !drawn) return;
    const l = family.addFires(viewer, data.fires, MIN_DETECTIONS_DRAWN);
    setLayer(l);
    return () => { l.stop(); setLayer(null); };
  }, [viewer, family, data, drawn]);
  useEffect(() => { layer?.setVisible(visible || storyShows); }, [layer, visible, storyShows]);
  useEffect(() => { layer?.highlight(selected); }, [layer, selected]);

  const byId = useMemo(() => new Map((data?.fires ?? []).map((f) => [f.id, f])), [data]);
  const byEvent = useMemo(() => {
    const out = new Map<string, Fire[]>();
    for (const [fid, eid] of matches) { const f = byId.get(fid); if (f) out.set(eid, [...(out.get(eid) ?? []), f]); }
    return out;
  }, [matches, byId]);
  const openHit = useCallback((id: string) => { const f = byId.get(id.replace(/^fire-/, "")); if (f) onOpen(f); }, [byId, onOpen]);
  const fireOf = useCallback((id: string) => (data ? byId.get(id) ?? null : undefined), [data, byId]);
  const evidenceFor = useCallback((eventId: string) => {
    const found = byEvent.get(eventId);
    return family && found ? createElement(family.FireSection, { fires: found }) : null;
  }, [byEvent, family]);
  const fireName = useCallback((f: Fire) => nameOf(f.lat, f.lon), [nameOf]);
  const titleOf = (eventId: string | undefined) => (eventId ? events.find((e) => e.id === eventId)?.title ?? null : null);

  const listLoad = !on ? { state: "off" as const }
    : data ? { state: "ready" as const, fires: data.fires, detections: data.file.records.detections, trueAt: data.file.trueAt, matched, partial: data.file.partial, minDetections: MIN_DETECTIONS_DRAWN }
      : load.state === "failed" ? load : { state: "loading" as const };
  const drawer = family
    ? createElement(family.FireList, { on, load: listLoad, at, now, selected, nameOf: fireName, onSwitch: setOn, onRetry: retry, onSelect: onOpen })
    : asked && drawerOpen
      ? createElement(FamilyDrawerStub, { id: "events-fires", title: "Fire detections", load: load.state === "failed" ? load : { state: "loading" as const }, onRetry: retry })
      : null;
  const shown = selected !== null ? byId.get(selected) ?? null : null;
  const card = family && data && shown
    ? createElement(family.FireCard, { key: shown.id, fire: shown, name: fireName(shown), wildfire: titleOf(matches.get(shown.id)), file: data.file, now,
      onGround: () => onGround(shown.lat, shown.lon), onBack, onClose })
    : selected !== null && load.state === "failed"
      ? createElement(FamilyUnavailable, { kicker: "Fire", message: load.message, onRetry: retry, onBack, onClose })
      : null;
  const layers = useMemo(() => (layer ? [layer] : NO_LAYERS), [layer]);
  const span = useMemo(() => (drawn && data ? fireSpan(data.fires, data.file.trueAt.getTime()) : null), [drawn, data]);
  const storyFires = useMemo(() => (data ? { trueAt: data.file.trueAt, fires: data.fires } : load.state === "failed" ? "failed" as const : "loading" as const),
    [data, load.state]);
  return { drawer, card, layers, openHit, fireOf, evidenceFor, span, storyFires };
}
