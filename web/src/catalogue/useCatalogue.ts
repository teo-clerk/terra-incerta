// The satellite catalogue on the globe: which classes are switched on (all off at first), each file fetched and
// decoded the first time something needs it (a class switched on, or a link naming one of its objects), drawn as its
// own layer, and kept for the visit. Nothing about the catalogue is fetched before that, its code included.

import type { CesiumWidget } from "@cesium/engine";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CatalogueObject, FeedName } from "./decode";
import type { CatalogueLayer } from "./layer";
import type { LoadedFeed } from "./loadCatalogue";
import type { CatalogueKey } from "./tally";

export type FeedLoad =
  | { state: "off" }
  | { state: "loading" }
  | { state: "failed"; error: string }
  | { state: "ready"; loaded: LoadedFeed };

export const FEEDS: readonly FeedName[] = ["catalogue", "starlink"];

export interface CatalogueView {
  shown: ReadonlySet<CatalogueKey>;
  toggle: (key: CatalogueKey, on: boolean) => void;
  feeds: Readonly<Record<FeedName, FeedLoad>>;
  retry: (feed: FeedName) => void;
  layers: readonly CatalogueLayer[];
  find: (feed: FeedName, norad: number) => CatalogueObject | null;
  /** Asks for the catalogue file without drawing a class (the point card's "What is watching this place?"). */
  need: () => void;
}

const OFF: Record<FeedName, FeedLoad> = { catalogue: { state: "off" }, starlink: { state: "off" } };

/** Which files the switches, the open card and anything that asked need. */
export function feedsNeeded(shown: ReadonlySet<CatalogueKey>, linked: FeedName | null, asked = false): Set<FeedName> {
  const out = new Set<FeedName>();
  if (asked || [...shown].some((k) => k !== "starlink")) out.add("catalogue");
  if (shown.has("starlink")) out.add("starlink");
  if (linked) out.add(linked);
  return out;
}

/** A ready file drawn on the globe, once per globe and file; its code is already loaded by then. */
function useFeedLayer(viewer: CesiumWidget | null, loaded: LoadedFeed | null): CatalogueLayer | null {
  const [layer, setLayer] = useState<CatalogueLayer | null>(null);
  useEffect(() => {
    if (!viewer || !loaded) return;
    let live = true;
    let made: CatalogueLayer | null = null;
    void import("./loadCatalogue").then((m) => {
      if (!live) return;
      made = m.drawFeed(viewer, loaded);
      setLayer(made);
    });
    return () => { live = false; made?.stop(); setLayer(null); };
  }, [viewer, loaded]);
  return layer;
}

/** ``fleet`` is the curated satellites' numbers, drawn once, as curated; null until their file has loaded.
 * ``selected`` is the open card's object, whose file is needed even with its class off. */
export function useCatalogue(viewer: CesiumWidget | null, fleet: ReadonlySet<number> | null,
  selected: { feed: FeedName; norad: number } | null): CatalogueView {
  const [shown, setShown] = useState<ReadonlySet<CatalogueKey>>(() => new Set());
  const [feeds, setFeeds] = useState<Record<FeedName, FeedLoad>>(OFF);
  const aborts = useRef(new Map<FeedName, AbortController>());
  const linked = selected?.feed ?? null;
  const [asked, setAsked] = useState(false);
  const need = useCallback(() => setAsked(true), []);
  const needed = useMemo(() => feedsNeeded(shown, linked, asked), [shown, linked, asked]);

  useEffect(() => {
    if (!fleet) return;
    for (const feed of FEEDS) {
      if (!needed.has(feed) || feeds[feed].state !== "off") continue;
      const abort = new AbortController();
      aborts.current.set(feed, abort);
      setFeeds((f) => ({ ...f, [feed]: { state: "loading" } }));
      import("./loadCatalogue")
        .then((m) => m.loadFeed(feed, fleet, abort.signal))
        .then((loaded) => setFeeds((f) => ({ ...f, [feed]: { state: "ready", loaded } })))
        .catch((error: unknown) => {
          // Stopped (the page left the globe): back to "off", so a later need starts it again.
          if (abort.signal.aborted) { setFeeds((f) => (f[feed].state === "loading" ? { ...f, [feed]: { state: "off" } } : f)); return; }
          window.reportError(error);
          setFeeds((f) => ({ ...f, [feed]: { state: "failed", error: error instanceof Error ? error.message : String(error) } }));
        });
    }
  }, [fleet, needed, feeds]);

  useEffect(() => {
    const running = aborts.current;
    return () => { running.forEach((a) => a.abort()); running.clear(); };
  }, []);

  const catalogueReady = feeds.catalogue.state === "ready" ? feeds.catalogue.loaded : null;
  const starlinkReady = feeds.starlink.state === "ready" ? feeds.starlink.loaded : null;
  const catalogueLayer = useFeedLayer(viewer, catalogueReady);
  const starlinkLayer = useFeedLayer(viewer, starlinkReady);
  const layerList = useMemo(() => [catalogueLayer, starlinkLayer].filter((l): l is CatalogueLayer => l !== null), [catalogueLayer, starlinkLayer]);
  useEffect(() => { layerList.forEach((l) => l.setShown(shown)); }, [layerList, shown]);
  const selectedFeed = selected?.feed ?? null, selectedNorad = selected?.norad ?? null;
  useEffect(() => {
    layerList.forEach((l) => l.select(l.feed === selectedFeed ? selectedNorad : null));
  }, [layerList, selectedFeed, selectedNorad]);

  const toggle = useCallback((key: CatalogueKey, on: boolean) => setShown((s) => {
    const next = new Set(s);
    if (on) next.add(key); else next.delete(key);
    return next;
  }), []);
  const retry = useCallback((feed: FeedName) => setFeeds((f) => (f[feed].state === "failed" ? { ...f, [feed]: { state: "off" } } : f)), []);
  const indexes = useMemo(() => ({
    catalogue: new Map(catalogueReady?.objects.map((o) => [o.norad, o]) ?? []),
    starlink: new Map(starlinkReady?.objects.map((o) => [o.norad, o]) ?? []),
  }), [catalogueReady, starlinkReady]);
  const find = useCallback((feed: FeedName, norad: number) => indexes[feed].get(norad) ?? null, [indexes]);
  return useMemo(() => ({ shown, toggle, feeds, retry, layers: layerList, find, need }), [shown, toggle, feeds, retry, layerList, find, need]);
}
