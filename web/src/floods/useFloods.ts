// The observed flood extents on the globe page: nothing at landing; their code and file arrive the first time the
// Events drawer opens with them switched on, or a link names an area.

import { createElement, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CesiumWidget } from "@cesium/engine";
import { FamilyDrawerStub, FamilyUnavailable } from "../families/Fallback";
import { floodSpan } from "../families/familySpans";
import { useLazyFamily } from "../families/useLazyFamily";
import type { FamilySpan } from "../feeds/spans";
import type { Nearable } from "../globe/picking";
import type { Flood } from "./flood";
import type { FloodLayer, FloodsDrawn } from "./floodLayer";

export interface FloodsView {
  drawer: ReactNode;
  card: ReactNode | null;
  layers: readonly Nearable[];
  openHit: (id: string) => void;
  floodOf: (id: string) => Flood | null | undefined;
  span: FamilySpan | null;
  /** What the layer draws now, for the tests; null while it is off. */
  drawn: () => FloodsDrawn | null;
}

type Options = {
  drawerOpen: boolean;
  visible: boolean;
  selected: string | null;
  now: Date;
  at: Date;
  onOpen: (f: Flood) => void;
  onBack: (() => void) | null;
  onClose: () => void;
};

const NO_LAYERS: readonly Nearable[] = [];
const chunk = () => import("./floodsFamily");

export function useFloods(viewer: CesiumWidget | null, o: Options): FloodsView {
  const { drawerOpen, visible, selected, now, at, onOpen, onBack, onClose } = o;
  const [on, setOn] = useState(true);
  const [layer, setLayer] = useState<FloodLayer | null>(null);
  const { module: family, load, asked, retry } = useLazyFamily((drawerOpen && on) || selected !== null, chunk, (f, signal) => f.loadFloods(signal));
  const data = load.state === "ready" ? load.data : null;
  useEffect(() => {
    if (!viewer || !family || !data || !on) return;
    const l = family.addFloods(viewer, data.floods, data.file.trueAt.getTime());
    setLayer(l);
    return () => { l.stop(); setLayer(null); };
  }, [viewer, family, data, on]);
  useEffect(() => { layer?.setVisible(visible); }, [layer, visible]);
  useEffect(() => { layer?.highlight(selected); }, [layer, selected]);

  const byId = useMemo(() => new Map((data?.floods ?? []).map((f) => [f.id, f])), [data]);
  const openHit = useCallback((id: string) => { const f = byId.get(id.replace(/^flood-/, "")); if (f) onOpen(f); }, [byId, onOpen]);
  const floodOf = useCallback((id: string) => (data ? byId.get(id) ?? null : undefined), [data, byId]);
  const drawn = useCallback(() => layer?.drawn() ?? null, [layer]);

  const listLoad = !on ? { state: "off" as const }
    : data ? { state: "ready" as const, floods: data.floods, trueAt: data.file.trueAt, partial: data.file.partial,
      mirrorBuilt: new Date(data.file.records.mirror_built), receded: data.file.records.receded }
      : load.state === "failed" ? load : { state: "loading" as const };
  const drawer = family
    ? createElement(family.FloodList, { on, load: listLoad, at, now, selected, onSwitch: setOn, onRetry: retry, onSelect: onOpen })
    : asked && drawerOpen
      ? createElement(FamilyDrawerStub, { id: "events-floods", title: "Copernicus EMS observed flood extent", what: "flood extents",
        load: load.state === "failed" ? load : { state: "loading" as const }, onRetry: retry })
      : null;
  const shown = selected !== null ? byId.get(selected) ?? null : null;
  const card = family && data && shown
    ? createElement(family.FloodCard, { key: shown.id, flood: shown, trueAt: data.file.trueAt, at, now, onBack, onClose })
    : selected !== null && load.state === "failed"
      ? createElement(FamilyUnavailable, { kicker: "Flood extent", message: load.message, onRetry: retry, onBack, onClose })
      : null;
  // Only the click test is given the layer's marks: the test hook asks for what it draws by its own name.
  const layers = useMemo(() => (layer ? [{ near: layer.near }] : NO_LAYERS), [layer]);
  const span = useMemo(() => (on && data ? floodSpan(data.floods, data.file.trueAt.getTime()) : null), [on, data]);
  return { drawer, card, layers, openHit, floodOf, span, drawn };
}
