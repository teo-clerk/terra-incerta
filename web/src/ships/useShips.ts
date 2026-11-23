// Ships on the globe page (fusion phase 7, stage 1): nothing at landing, and nothing asked of Digitraffic until their
// switch is turned on. Then their code arrives from this site, the browser asks Digitraffic about once a minute, and
// the ships are drawn at the clock's time with a plate. Turning the switch off stops the asking.

import { createElement, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { CesiumWidget } from "@cesium/engine";
import { useLazyFamily } from "../families/useLazyFamily";
import type { FamilySpan } from "../feeds/spans";
import type { ShipFeedView } from "./feed";
import type { ShipLayer, ShipsDrawn } from "./layer";

export type ShipsState = "off" | "loading" | "live" | "stale" | "failed";

export interface ShipsView {
  state: ShipsState;
  plate: ReactNode | null;
  span: FamilySpan | null;
  retry: () => void;
  /** What is drawn now, for the tests; null while off. */
  drawn: () => ShipsDrawn | null;
}

type Options = {
  on: boolean;
  atMs: number;
  onOpenLayers: () => void;
};

const chunk = () => import("./shipsFamily");
const nothingToFetch = async () => true;

export function useShips(viewer: CesiumWidget | null, { on, atMs, onOpenLayers }: Options): ShipsView {
  const { module: family, load, retry: retryChunk } = useLazyFamily(on, chunk, nothingToFetch);
  const [feed, setFeed] = useState<ShipFeedView | null>(null);
  // "Try again" after a failure: the chunk if that failed, else a fresh start of the asking (it had no ships yet).
  const [attempt, setAttempt] = useState(0);
  const [layer, setLayer] = useState<ShipLayer | null>(null);
  const layerRef = useRef<ShipLayer | null>(null);
  useEffect(() => { layerRef.current = layer; }, [layer]);

  useEffect(() => {
    if (!family || !on) return;
    const stop = family.startBrowserFeed(setFeed);
    return () => { stop(); setFeed(null); };
  }, [family, on, attempt]);
  useEffect(() => {
    if (!viewer || !family || !on) return;
    const l = family.addShips(viewer);
    setLayer(l);
    return () => { l.stop(); setLayer(null); };
  }, [viewer, family, on]);
  const fleet = feed?.fleet ?? null;
  useEffect(() => { if (layer && fleet) layer.setFleet(fleet); }, [layer, fleet]);
  useEffect(() => { layer?.setTime(atMs); }, [layer, atMs]);

  const state: ShipsState = !on ? "off" : load.state === "failed" ? "failed" : feed ? feed.state : "loading";
  const span = useMemo(() => (on && family && fleet ? family.shipsSpan(fleet) : null), [on, family, fleet]);
  const plate = !on ? null : family && feed
    ? createElement(family.ShipsPlate, { view: feed, atMs, now: new Date(), onOpenLayers })
    : createElement("section", { className: "plate key-plate", "aria-label": "Key for the ships" },
      createElement("button", { type: "button", className: "key-head link-button", onClick: onOpenLayers }, "Ships"),
      createElement("span", { className: "plate-when", role: "status" }, state === "failed" ? "The ships did not load." : "Loading the ships…"));
  const drawn = useMemo(() => () => layerRef.current?.drawn() ?? null, []);
  const chunkFailed = load.state === "failed";
  const retry = useCallback(() => (chunkFailed ? retryChunk() : setAttempt((n) => n + 1)), [chunkFailed, retryChunk]);
  return { state, plate, span, retry, drawn };
}
