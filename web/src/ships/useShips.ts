// Ships on the globe page (fusion phase 7, stages 1 and 2): nothing at landing, and nothing asked of Digitraffic until
// their switch is turned on. Then their code arrives from this site, the browser asks Digitraffic about once a minute,
// and the ships are drawn at the clock's time with a plate. Turning the switch off stops the asking. A ship clicked, or
// named by a link, opens its card (ShipCardPanel.tsx, in their chunk); a link opened with ships off loads only their
// code, from this site, and its card says how to turn them on.

import { createElement, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { CesiumWidget } from "@cesium/engine";
import { useLazyFamily } from "../families/useLazyFamily";
import type { FamilySpan } from "../feeds/spans";
import type { Nearable, ScreenPoint } from "../globe/picking";
import type { ShipFeedView } from "./feed";
import { FamilyUnavailable } from "../families/Fallback";
import type { ShipLayer, ShipsDrawn } from "./layer";

export type ShipsState = "off" | "loading" | "live" | "stale" | "failed";

export interface ShipsView {
  state: ShipsState;
  /** What to say aloud about the ships, for the page's one live region; changes only with their state. */
  status: string;
  plate: ReactNode | null;
  span: FamilySpan | null;
  retry: () => void;
  /** What is drawn now, for the tests; null while off. */
  drawn: () => ShipsDrawn | null;
  /** The selected ship's card, or null. */
  card: ReactNode | null;
  /** For the click test: the ships drawn (none while off). */
  layers: readonly Nearable[];
  /** Opens the ship a click landed on; false if the hit is not a ship. */
  openHit: (hit: ScreenPoint) => boolean;
  /** Flies to the selected ship once it is drawn (a link's landing, or ships turned on from its card). */
  flyWhenSeen: (mmsi: number) => void;
  stopFollow: () => void;
}

type Options = {
  on: boolean;
  atMs: number;
  onOpenLayers: () => void;
  /** The ship whose card is open, if any. */
  selected: number | null;
  /** Opens a ship's card, flying to where it is drawn if that is known. */
  open: (mmsi: number, at: { lat: number; lon: number } | null) => void;
  fly: (lat: number, lon: number) => void;
  onTurnOn: () => void;
  onBack: (() => void) | null;
  onClose: () => void;
};

const SHIP_HIT = /^ship-(\d{9})$/;

const chunk = () => import("./shipsFamily");
const nothingToFetch = async () => true;
/** While ships are on, "now" moves on this often even with the clock paused: their fading and the plate's age follow. */
const NOW_EVERY_MS = 30_000;
const STATUS: Record<ShipsState, string> = {
  off: "", loading: "Asking Digitraffic for the ships…", live: "Ships drawn.", stale: "Digitraffic has not answered lately.",
  failed: "The ships did not load.",
};

/** What is said aloud about the ships, in the page's one live region for them: only when their state changes, never
 * as their age ticks on. */
export function shipsStatus(state: ShipsState, throttled: boolean): string {
  return state === "failed" && throttled ? "Digitraffic asked to be asked less often." : STATUS[state];
}

export function useShips(viewer: CesiumWidget | null, o: Options): ShipsView {
  const { on, atMs, onOpenLayers, selected, open, fly, onTurnOn, onBack, onClose } = o;
  const { module: family, load, retry: retryChunk } = useLazyFamily(on || selected !== null, chunk, nothingToFetch);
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
  const [wallMs, setWallMs] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setWallMs(Date.now());
    const id = window.setInterval(() => setWallMs(Date.now()), NOW_EVERY_MS);
    return () => window.clearInterval(id);
  }, [on]);
  // Now on Digitraffic's clock: the visitor's, corrected when it is behind (feed.ts), at the latest clock tick or beat.
  const nowMs = Math.max(wallMs, Date.now()) + (feed?.skewMs ?? 0);
  const fleet = feed?.fleet ?? null;
  useEffect(() => { if (layer && fleet) layer.setFleet(fleet); }, [layer, fleet]);
  useEffect(() => { layer?.setTime(atMs, nowMs); }, [layer, atMs, nowMs]);

  const state: ShipsState = !on ? "off" : load.state === "failed" ? "failed" : feed ? feed.state : "loading";
  const span = useMemo(() => (on && family && fleet ? family.shipsSpan(fleet) : null), [on, family, fleet]);
  const plate = !on ? null : family && feed
    ? createElement(family.ShipsPlate, { view: feed, atMs, now: new Date(nowMs), onOpenLayers })
    : createElement("section", { className: "plate key-plate", "aria-label": "Key for the ships" },
      createElement("button", { type: "button", className: "key-head link-button", onClick: onOpenLayers }, "Ships"),
      createElement("span", { className: "plate-when" }, state === "failed" ? "The ships did not load." : "Loading the ships…"));
  const drawn = useMemo(() => () => layerRef.current?.drawn() ?? null, []);
  const chunkFailed = load.state === "failed";
  const retry = useCallback(() => (chunkFailed ? retryChunk() : setAttempt((n) => n + 1)), [chunkFailed, retryChunk]);

  useEffect(() => { layer?.highlight(selected); }, [layer, selected]);
  const layers = useMemo(() => (layer ? [layer] : []), [layer]);
  const openHit = useCallback((hit: ScreenPoint) => {
    const m = hit.kind === "ship" ? SHIP_HIT.exec(hit.id) : null;
    if (!m) return false;
    const mmsi = Number(m[1]);
    const at = layerRef.current?.markOf(mmsi) ?? null;
    open(mmsi, at);
    return true;
  }, [open]);
  // A link's ship is flown to once Digitraffic has answered and it is drawn; not at all if it is not in the answer.
  // The fleet as Digitraffic last gave it; null until its first answer (the feed starts with an empty one, loading).
  const known = feed && feed.updatedMs !== null ? feed.fleet : null;
  const [seek, setSeek] = useState<number | null>(null);
  const flyWhenSeen = useCallback((mmsi: number) => setSeek(mmsi), []);
  const sought = seek !== null && seek === selected && on && family && known ? known.get(seek) ?? null : undefined;
  const seen = sought ? family?.shipMarkAt(sought, atMs, nowMs) ?? null : null;
  const seenAt = useRef(seen);
  useEffect(() => { seenAt.current = seen; });
  const found = seen !== null;
  // Decided on Digitraffic's first answer with the ship's card open: flown to if drawn then, else never (a later scrub
  // of the clock must not fly the camera at a moment the visitor did not choose).
  useEffect(() => {
    if (seek === null) return;
    if (seek !== selected) { setSeek(null); return; }
    if (sought === undefined) return;
    if (found && seenAt.current) fly(seenAt.current.lat, seenAt.current.lon);
    setSeek(null);
  }, [seek, selected, sought, found, fly]);
  const turnOn = useCallback(() => { onTurnOn(); if (selected !== null) setSeek(selected); }, [onTurnOn, selected]);
  const followStop = useRef<(() => void) | null>(null);
  const onFollowing = useCallback((stop: (() => void) | null) => { followStop.current = stop; }, []);
  const stopFollow = useCallback(() => followStop.current?.(), []);
  const card = selected === null ? null
    : family ? createElement(family.ShipCardPanel, { key: selected, viewer, mmsi: selected, on, fleet: known, layer, atMs, nowMs, onTurnOn: turnOn, onFollowing, onBack, onClose })
    : load.state === "failed" ? createElement(FamilyUnavailable, { kicker: "Ship", message: load.message, onRetry: retryChunk, onBack, onClose })
    : null;
  return { state, status: shipsStatus(state, feed?.throttled ?? false), plate, span, retry, drawn, card, layers, openHit, flyWhenSeen, stopFollow };
}
