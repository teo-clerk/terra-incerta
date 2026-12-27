// Imagery layers from the registry, one Cesium layer each, in registry order (first = bottom). Daily layers follow
// the clock's day: when it changes, the new day is added above the old one and the old one is removed only once
// the globe has queued and then finished loading the new tiles, so the picture never goes blank between days and
// its label changes when the picture does. A day whose tiles fail is dropped: the old day stays, labelled as itself.
// Frame layers (clouds every ten minutes, rain every half hour) follow the clock's time the same way, one frame at a
// time (layers/frames.ts): a frame whose tiles fail is marked missing and the one before it is shown, and the next
// frame is asked for only once the one loading has shown, so a clock playing fast moves the clouds as fast as they load.
// The console's measured look can hold one layer on (layers/choice.ts): it is drawn and listed as on while the
// visitor's own switches wait underneath, and switching on another of its group ends the hold.

import type { CesiumWidget, ImageryLayer, ImageryProvider } from "@cesium/engine";
import { type Dispatch, type RefObject, type SetStateAction, useEffect, useMemo, useRef, useState } from "react";
import { drawnSwitches, endsHold, switchOf, withToggle } from "../layers/choice";
import { dayShown, isoDay, shownAt, type Shown } from "../layers/days";
import type { Layer } from "../lib/types";
import { mayAsk } from "../layers/ask";
import { anyTileArrived, imageryLayerFor, viewFade } from "./cesium";
import { DETAIL_LAYER, detailStrength } from "./detail";
import { whenLoaded } from "./swap";

/** Tile errors before a layer is reported as failing (a stray 404 at the edge of coverage is normal). */
const FAILING_AFTER_ERRORS = 5;
/** The old day is removed after this long even if tiles are still loading (a slow or failing provider). */
const SWAP_TIMEOUT_MS = 10_000;
/** How often frame layers look again while the clock stands still: the newest published frame moves with the wall clock. */
const FRAME_RECHECK_MS = 60_000;
/** A frame layer with no frame recent enough is hidden; its Cesium layer keeps a placeholder time it never asks for. */
const NO_FRAME = "1970-01-01T00:00:00Z";
/** A frame marked missing is tried again after this long: it may only have been published late, or a request failed. */
const MISSING_RETRY_MS = 10 * 60_000;

export interface ImageryState {
  /** How strongly the close-up detail is drawn (globe/detail.ts): 0 while it is not. */
  detail: number;
  /** Whether a picture of the close-up has arrived this visit: until one does (Esri out of reach, or refusing the
   * site's key), what is on view is still the mosaic. */
  detailArrived: boolean;
  /** The switches as drawn: the visitor's, with a held layer on. */
  enabled: Readonly<Record<string, boolean>>;
  /** The visitor's own switches, under any hold. */
  chosen: Readonly<Record<string, boolean>>;
  opacity: Record<string, number>;
  failing: Record<string, boolean>;
  /** The day or frame each layer is showing now. */
  shown: Record<string, Shown>;
  /** Layers whose next day or frame is loading, with its url token. */
  loading: Record<string, string>;
  toggle: (id: string, on: boolean) => void;
  setAlpha: (id: string, value: number) => void;
}

/** ``detail`` is the close-up's strength (globe/detail.ts); left out, it is not drawn. */
export type Look = { enabled: Readonly<Record<string, boolean>>; opacity: Record<string, number>; heightKm: number; detail?: number };
type Pending = { il: ImageryLayer; day: string; cancel: () => void };
/** ``missing`` holds the frames that failed and when (wall clock); ``blank`` is a frame layer with no frame recent enough. */
/** ``shown`` is what the layer's row says; ``held`` the day or frame its imagery layer holds. They differ only while a
 * frame layer is off: its row still follows the clock, and its imagery is swapped when it is turned on. */
type Entry = { layer: Layer; il: ImageryLayer; shown: Shown; held: string; pending: Pending | null; missing: ReadonlyMap<number, number>; blank: boolean };
type Setter<T> = Dispatch<SetStateAction<Record<string, T>>>;

/** What a swap needs from the hook: the globe, the look and clock as they are now, and the state it reports to. */
interface SwapContext {
  viewer: CesiumWidget;
  look: RefObject<Look>;
  clockMs: RefObject<number>;
  errorWatch: Map<ImageryLayer, () => void>;
  setShown: Setter<Shown>;
  setLoading: Setter<string>;
  setFailing: Setter<boolean>;
}

/** Whether a layer's switch is on and its host may be asked: what it takes to be drawn, zoom aside. */
export const switchedOn = (layer: Layer, look: Look): boolean => (look.enabled[switchOf(layer)] ?? false) && mayAsk(layer);

/** A part (one disc of a picture several satellites make) is drawn under its whole's switch and opacity. */
export function applyLook(il: ImageryLayer, layer: Layer, look: Look, blank = false): void {
  // The close-up comes in as the others fade out, and by a rule of its own (globe/detail.ts).
  const fade = layer.id === DETAIL_LAYER ? look.detail ?? 0 : viewFade(layer.min_view_km, look.heightKm);
  const id = switchOf(layer);
  // A layer from a new host turned on by anything but its switch (a hold, a story) stays hidden until the visitor
  // presses it (layers/ask.ts): hidden, its tiles are not asked for or retried, and other layers' swaps never wait on it.
  il.show = !blank && (look.enabled[id] ?? false) && fade > 0 && mayAsk(layer);
  il.alpha = (look.opacity[id] ?? layer.opacity) * fade;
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

const without = <T,>(prev: Record<string, T>, id: string): Record<string, T> => {
  const { [id]: _, ...rest } = prev;
  return rest;
};

/** Put ``target`` above the entry's layer and remove the old one once the globe has loaded the new tiles (or after the
 * timeout). ``onFails`` is told when the new layer's tiles fail, with the layer and whether it was still loading (the
 * caller decides whether to drop it); ``onShown`` once it has replaced the old one. */
function swapIn(ctx: SwapContext, entry: Entry, target: Shown, onFails: (il: ImageryLayer, pending: boolean) => void,
  onShown: () => void = () => {}): void {
  const v = ctx.viewer;
  const id = entry.layer.id;
  const next = imageryLayerFor(entry.layer, target.day);
  if (!next) return;
  applyLook(next, entry.layer, ctx.look.current);
  v.imageryLayers.add(next, v.imageryLayers.indexOf(entry.il) + 1);
  // Whether the new frame lost tiles while it loaded: if so, arriving it keeps the layer's failing flag rather than
  // clearing it, so the flag (a live caveat on the row) does not flap with each frame while the clock plays.
  let nextFailed = false;
  ctx.errorWatch.set(next, watchErrors(next, () => {
    const pending = entry.pending?.il === next;
    if (pending) nextFailed = true;
    onFails(next, pending);
  }));
  const drop = (il: ImageryLayer) => {
    ctx.errorWatch.get(il)?.();
    ctx.errorWatch.delete(il);
    if (!v.isDestroyed()) v.imageryLayers.remove(il, true);
  };
  let stopWaiting = () => {};
  const settle = () => {
    stopWaiting();
    if (!nextFailed) ctx.setFailing((prev) => (prev[id] ? { ...prev, [id]: false } : prev));
    drop(entry.il);
    entry.il = next;
    entry.shown = target;
    entry.held = target.day;
    entry.pending = null;
    entry.blank = false;
    ctx.setShown((prev) => ({ ...prev, [id]: target }));
    ctx.setLoading((prev) => without(prev, id));
    onShown();
  };
  const cancel = () => {
    stopWaiting();
    drop(next);
    entry.pending = null;
    ctx.setLoading((prev) => without(prev, id));
  };
  entry.pending = { il: next, day: target.day, cancel };
  // A hidden layer loads nothing, so there is nothing to wait for.
  if (!entry.il.show) { settle(); return; }
  ctx.setLoading((prev) => ({ ...prev, [id]: target.day }));
  // A slow provider: after the timeout, show the new day as it arrives rather than hold the old one for ever.
  stopWaiting = whenLoaded(v.scene.globe, settle, SWAP_TIMEOUT_MS);
}

const sameShown = (a: Shown, b: Shown): boolean =>
  a.day === b.day && a.latest === b.latest && (a.frame?.skipped ?? null) === (b.frame?.skipped ?? null);

/** The frames still counted missing: each is tried again once ``MISSING_RETRY_MS`` has passed. */
function stillMissing(entry: Entry, nowMs: number): ReadonlySet<number> {
  return new Set([...entry.missing].filter(([, at]) => nowMs - at < MISSING_RETRY_MS).map(([ms]) => ms));
}

/** Show the frame the layer's rule picks at the clock's time now, unless one is loading: its arrival steps again, so
 * the frame shown catches up with a clock that moved meanwhile (a jump back while a frame loads shows that frame for
 * as long as it takes to load, then the right one). */
function stepFrame(ctx: SwapContext, entry: Entry): void {
  if (entry.pending || ctx.viewer.isDestroyed()) return;
  const clockMs = ctx.clockMs.current;
  const nowMs = Date.now();
  const missing = stillMissing(entry, nowMs);
  const target = shownAt(entry.layer, isoDay(new Date(clockMs)), clockMs, nowMs, missing);
  const id = entry.layer.id;
  // A layer that is off, or waits for its host to be asked, only has its row follow the clock: making and dropping
  // its frames would wake the globe for nothing. Turned on (the stepping effect runs on the switches too), the frame
  // its imagery holds differs from its row's, and it swaps.
  if (!switchedOn(entry.layer, ctx.look.current)) {
    if (!sameShown(target, entry.shown)) {
      entry.shown = target;
      ctx.setShown((prev) => ({ ...prev, [id]: target }));
    }
    return;
  }
  const blank = (target.frame?.ms ?? null) === null;
  if (blank || target.day === entry.held) {
    entry.blank = blank;
    applyLook(entry.il, entry.layer, ctx.look.current, blank);
    if (blank && missing.size > 0) ctx.setFailing((prev) => ({ ...prev, [id]: true }));
    if (!sameShown(target, entry.shown)) {
      entry.shown = target;
      ctx.setShown((prev) => ({ ...prev, [id]: target }));
    }
    return;
  }
  swapIn(ctx, entry, target, (il) => frameFails(ctx, entry, il, target), () => stepFrame(ctx, entry));
}

/** A frame's tiles failed. If none of them ever arrived, the frame is missing: it is dropped if still loading, and
 * the frame before it is tried, back to the oldest the rule allows. If some arrived, the frame exists and only lost
 * a few tiles: the layer is reported as failing and keeps it. */
function frameFails(ctx: SwapContext, entry: Entry, il: ImageryLayer, frame: Shown): void {
  if (anyTileArrived(il)) {
    ctx.setFailing((prev) => ({ ...prev, [entry.layer.id]: true }));
    return;
  }
  const ms = frame.frame?.ms ?? null;
  if (entry.pending?.il === il) entry.pending.cancel();
  if (ms === null) return;
  entry.missing = new Map([...entry.missing, [ms, Date.now()]]);
  stepFrame(ctx, entry);
}

/** ``clockMs`` is the clock's time, rounded down to a frame grain (layers/frames.ts); ``held`` is a layer the console
 * holds on (or null); ``onHoldEnds`` is told when the visitor switches on another of its group, which ends the hold.
 * ``story`` is the rows a playing story's chapter shows, drawn over the visitor's switches (layers/choice.ts), or null
 * when no story plays; it must keep its identity while its ids do not change, or every row is drawn again. */
export function useImagery(viewer: CesiumWidget | null, layers: Layer[] | null, heightKm: number, clockDay: string,
  clockMs: number, held: string | null = null, onHoldEnds: () => void = () => {}, story: readonly string[] | null = null): ImageryState {
  const [chosen, setEnabled] = useState<Record<string, boolean>>({});
  const enabled = useMemo(() => (layers ? drawnSwitches(layers, chosen, held, story) : chosen), [layers, chosen, held, story]);
  const [opacity, setOpacity] = useState<Record<string, number>>({});
  const [failing, setFailing] = useState<Record<string, boolean>>({});
  const [shown, setShown] = useState<Record<string, Shown>>({});
  const [loading, setLoading] = useState<Record<string, string>>({});
  const [detailArrived, setDetailArrived] = useState(false);
  const detail = useMemo(() => (layers ? detailStrength(layers, { enabled, opacity, heightKm }) : 0), [layers, enabled, opacity, heightKm]);
  const made = useRef<Map<string, Entry>>(new Map());
  const look = useRef<Look>({ enabled, opacity, heightKm, detail });
  const dayRef = useRef(clockDay);
  const clockRef = useRef(clockMs);
  const errorWatch = useRef<Map<ImageryLayer, () => void>>(new Map());

  useEffect(() => { look.current = { enabled, opacity, heightKm, detail }; }, [enabled, opacity, heightKm, detail]);
  useEffect(() => { dayRef.current = clockDay; }, [clockDay]);
  useEffect(() => { clockRef.current = clockMs; }, [clockMs]);

  useEffect(() => {
    if (!viewer || !layers) return;
    const map = made.current;
    const watches = errorWatch.current;
    const ctx: SwapContext = { viewer, look, clockMs: clockRef, errorWatch: watches, setShown, setLoading, setFailing };
    const nowMs = Date.now();
    let current = true;
    const initial: Record<string, Shown> = {};
    for (const layer of layers) {
      const frames = layer.tiles.temporal === "subdaily";
      const day = frames ? shownAt(layer, dayRef.current, clockRef.current, nowMs) : dayShown(layer, dayRef.current, new Date(nowMs));
      const blank = frames && (day.frame?.ms ?? null) === null;
      const il = imageryLayerFor(layer, blank ? NO_FRAME : day.day, layer.id === DETAIL_LAYER ? () => { if (current) setDetailArrived(true); } : undefined);
      if (!il) continue;
      // The close-up starts hidden, so nothing of it is asked for before the camera is close.
      il.show = layer.default_on && !blank && layer.id !== DETAIL_LAYER;
      viewer.imageryLayers.add(il);
      const entry: Entry = { layer, il, shown: day, held: day.day, pending: null, missing: new Map(), blank };
      watches.set(il, watchErrors(il, frames
        ? () => frameFails(ctx, entry, il, day)
        : () => setFailing((prev) => ({ ...prev, [layer.id]: true }))));
      map.set(layer.id, entry);
      initial[layer.id] = day;
    }
    setShown(initial);
    setLoading({});
    setFailing({});
    setDetailArrived(false);
    setEnabled(Object.fromEntries(layers.map((l) => [l.id, l.default_on])));
    return () => {
      current = false;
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
    const ctx: SwapContext = { viewer, look, clockMs: clockRef, errorWatch: errorWatch.current, setShown, setLoading, setFailing };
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
      // The new day failing while it is still pending: the old day stays on screen, labelled as itself.
      swapIn(ctx, entry, target, (_il, pending) => {
        if (pending) entry.pending?.cancel();
        setFailing((prev) => ({ ...prev, [entry.layer.id]: true }));
      });
    }
  }, [viewer, clockDay, layers]);

  // The clock crossed a frame boundary, or the wall clock published a newer frame: frame layers step.
  useEffect(() => {
    if (!viewer || !layers) return;
    const ctx: SwapContext = { viewer, look, clockMs: clockRef, errorWatch: errorWatch.current, setShown, setLoading, setFailing };
    const stepAll = () => {
      for (const entry of made.current.values()) if (entry.layer.tiles.temporal === "subdaily") stepFrame(ctx, entry);
    };
    stepAll();
    const id = window.setInterval(stepAll, FRAME_RECHECK_MS);
    return () => window.clearInterval(id);
  }, [viewer, clockMs, layers, enabled]);

  useEffect(() => {
    const current = { enabled, opacity, heightKm, detail };
    for (const entry of made.current.values()) {
      applyLook(entry.il, entry.layer, current, entry.blank);
      if (entry.pending) applyLook(entry.pending.il, entry.layer, current);
    }
  }, [enabled, opacity, heightKm, detail]);

  return {
    detail,
    detailArrived,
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
