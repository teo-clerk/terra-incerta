// Imagery layers from the registry, one Cesium layer each, in registry order (first = bottom). Daily layers follow
// the clock's day: when it changes, the new day is added above the old one and the old one is removed only once
// the globe has queued and then finished loading the new tiles, so the picture never goes blank between days and
// its label changes when the picture does. A day whose tiles fail is dropped: the old day stays, labelled as itself.
// The console's measured look can hold one layer on (layers/choice.ts): it is drawn and listed as on while the
// visitor's own switches wait underneath, and switching on another of its group ends the hold.

import type { CesiumWidget, ImageryLayer, ImageryProvider } from "@cesium/engine";
import { useEffect, useMemo, useRef, useState } from "react";
import { drawnSwitches, endsHold, withToggle } from "../layers/choice";
import { dayShown, type Shown } from "../layers/days";
import type { Layer } from "../lib/types";
import { imageryLayerFor, viewFade } from "./cesium";
import { whenLoaded } from "./swap";

/** Tile errors before a layer is reported as failing (a stray 404 at the edge of coverage is normal). */
const FAILING_AFTER_ERRORS = 5;
/** The old day is removed after this long even if tiles are still loading (a slow or failing provider). */
const SWAP_TIMEOUT_MS = 10_000;

export interface ImageryState {
  /** The switches as drawn: the visitor's, with a held layer on. */
  enabled: Readonly<Record<string, boolean>>;
  /** The visitor's own switches, under any hold. */
  chosen: Readonly<Record<string, boolean>>;
  opacity: Record<string, number>;
  failing: Record<string, boolean>;
  /** The day each layer is showing now. */
  shown: Record<string, Shown>;
  /** Daily layers whose next day is loading, with that day. */
  loading: Record<string, string>;
  toggle: (id: string, on: boolean) => void;
  setAlpha: (id: string, value: number) => void;
}

type Look = { enabled: Readonly<Record<string, boolean>>; opacity: Record<string, number>; heightKm: number };
type Entry = { layer: Layer; il: ImageryLayer; shown: Shown; pending: { il: ImageryLayer; day: string; cancel: () => void } | null };

function applyLook(il: ImageryLayer, layer: Layer, look: Look): void {
  const fade = viewFade(layer.min_view_km, look.heightKm);
  il.show = (look.enabled[layer.id] ?? false) && fade > 0;
  il.alpha = (look.opacity[layer.id] ?? layer.opacity) * fade;
}

/** Count a provider's tile errors; ``onFailing`` is called once the count reaches the threshold. */
function watchErrors(il: ImageryLayer, onFailing: () => void): () => void {
  let errors = 0;
  const removers: (() => void)[] = [];
  const mark = () => { errors += 1; if (errors === FAILING_AFTER_ERRORS) onFailing(); };
  const watch = (provider: ImageryProvider) => { removers.push(provider.errorEvent.addEventListener(mark)); };
  if (il.ready) watch(il.imageryProvider);
  else removers.push(il.readyEvent.addEventListener(watch));
  removers.push(il.errorEvent.addEventListener(onFailing));
  return () => removers.forEach((r) => r());
}

/** ``held`` is a layer the console holds on (or null); ``onHoldEnds`` is told when the visitor switches on another of
 * its group, which ends the hold. */
export function useImagery(viewer: CesiumWidget | null, layers: Layer[] | null, heightKm: number, clockDay: string,
  held: string | null = null, onHoldEnds: () => void = () => {}): ImageryState {
  const [chosen, setEnabled] = useState<Record<string, boolean>>({});
  const enabled = useMemo(() => (layers ? drawnSwitches(layers, chosen, held) : chosen), [layers, chosen, held]);
  const [opacity, setOpacity] = useState<Record<string, number>>({});
  const [failing, setFailing] = useState<Record<string, boolean>>({});
  const [shown, setShown] = useState<Record<string, Shown>>({});
  const [loading, setLoading] = useState<Record<string, string>>({});
  const made = useRef<Map<string, Entry>>(new Map());
  const look = useRef<Look>({ enabled, opacity, heightKm });
  const dayRef = useRef(clockDay);
  const errorWatch = useRef<Map<ImageryLayer, () => void>>(new Map());

  useEffect(() => { look.current = { enabled, opacity, heightKm }; }, [enabled, opacity, heightKm]);
  useEffect(() => { dayRef.current = clockDay; }, [clockDay]);

  useEffect(() => {
    if (!viewer || !layers) return;
    const map = made.current;
    const watches = errorWatch.current;
    const now = new Date();
    const initial: Record<string, Shown> = {};
    for (const layer of layers) {
      const day = dayShown(layer, dayRef.current, now);
      const il = imageryLayerFor(layer, day.day);
      if (!il) continue;
      il.show = layer.default_on;
      viewer.imageryLayers.add(il);
      watches.set(il, watchErrors(il, () => setFailing((prev) => ({ ...prev, [layer.id]: true }))));
      map.set(layer.id, { layer, il, shown: day, pending: null });
      initial[layer.id] = day;
    }
    setShown(initial);
    setLoading({});
    setFailing({});
    setEnabled(Object.fromEntries(layers.map((l) => [l.id, l.default_on])));
    return () => {
      for (const stop of watches.values()) stop();
      watches.clear();
      for (const entry of map.values()) {
        entry.pending?.cancel();
        if (!viewer.isDestroyed()) viewer.imageryLayers.remove(entry.il, true);
      }
      map.clear();
    };
  }, [viewer, layers]);

  // The clock's day changed: every daily layer whose shown day differs swaps to the new one.
  useEffect(() => {
    if (!viewer) return;
    const now = new Date();
    for (const entry of made.current.values()) {
      if (entry.layer.tiles.temporal !== "daily") continue;
      const target = dayShown(entry.layer, clockDay, now);
      if (entry.pending?.day === target.day) continue;
      entry.pending?.cancel();
      if (target.day === entry.shown.day) {
        if (target.latest !== entry.shown.latest) {
          entry.shown = target;
          setShown((prev) => ({ ...prev, [entry.layer.id]: target }));
        }
        continue;
      }
      swap(viewer, entry, target);
    }

    function swap(v: CesiumWidget, entry: Entry, target: Shown) {
      const id = entry.layer.id;
      const next = imageryLayerFor(entry.layer, target.day);
      if (!next) return;
      applyLook(next, entry.layer, look.current);
      v.imageryLayers.add(next, v.imageryLayers.indexOf(entry.il) + 1);
      // The new day failing while it is still pending: keep the old day on screen, labelled as itself.
      errorWatch.current.set(next, watchErrors(next, () => {
        setFailing((prev) => ({ ...prev, [id]: true }));
        if (entry.pending?.il === next) entry.pending.cancel();
      }));
      const drop = (il: ImageryLayer) => {
        errorWatch.current.get(il)?.();
        errorWatch.current.delete(il);
        if (!v.isDestroyed()) v.imageryLayers.remove(il, true);
      };
      let stopWaiting = () => {};
      const settle = () => {
        stopWaiting();
        setFailing((prev) => (prev[id] ? { ...prev, [id]: false } : prev));
        drop(entry.il);
        entry.il = next;
        entry.shown = target;
        entry.pending = null;
        setShown((prev) => ({ ...prev, [id]: target }));
        setLoading((prev) => { const { [id]: _, ...rest } = prev; return rest; });
      };
      const cancel = () => {
        stopWaiting();
        drop(next);
        entry.pending = null;
        setLoading((prev) => { const { [id]: _, ...rest } = prev; return rest; });
      };
      entry.pending = { il: next, day: target.day, cancel };
      // A hidden layer loads nothing, so there is nothing to wait for.
      if (!entry.il.show) { settle(); return; }
      setLoading((prev) => ({ ...prev, [id]: target.day }));
      // A slow provider: after the timeout, show the new day as it arrives rather than hold the old one for ever.
      stopWaiting = whenLoaded(v.scene.globe, settle, SWAP_TIMEOUT_MS);
    }
  }, [viewer, clockDay, layers]);

  useEffect(() => {
    const current = { enabled, opacity, heightKm };
    for (const entry of made.current.values()) {
      applyLook(entry.il, entry.layer, current);
      if (entry.pending) applyLook(entry.pending.il, entry.layer, current);
    }
  }, [enabled, opacity, heightKm]);

  return {
    enabled,
    chosen,
    opacity,
    failing,
    shown,
    loading,
    toggle: (id, on) => {
      if (layers && endsHold(layers, held, id, on)) onHoldEnds();
      setEnabled((prev) => (layers ? withToggle(layers, prev, id, on) : { ...prev, [id]: on }));
    },
    setAlpha: (id, value) => setOpacity((prev) => ({ ...prev, [id]: value })),
  };
}
