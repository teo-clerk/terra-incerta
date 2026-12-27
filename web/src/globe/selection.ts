// What the card shows, the trail the Back button walks, and the URL that shares it: #/?sat=60989,
// #/?event=usgs-us7000ty43, #/?ship=230999001 or #/?lat=40.83&lon=14.14&name=Campi%20Flegrei. Anything malformed in a link is ignored,
// never guessed at.

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FeedName } from "../catalogue/decode";
import { EVENT_ID } from "../events/types";
import type { Place } from "../place/PlaceFinder";
import { sightById, type Sight } from "../place/sights";
import { hemi } from "../place/search";
import { parseStoryLink } from "./storyLink";

export const sightPlace = (s: Sight): Place => ({ lat: s.lat, lon: s.lon, name: s.name, sight: s.id });

/** The phase 4 families with records of their own: each is the name of its link's parameter (#/?launch=…). */
export type FamilyName = "launch" | "perimeter" | "flood" | "fire" | "cyclone";
export const FAMILY_NAMES: readonly FamilyName[] = ["launch", "perimeter", "flood", "fire", "cyclone"];
const FAMILY_ID = /^[A-Za-z0-9_.:-]{1,64}$/;

export type Selection =
  | { kind: "satellite"; norad: number }
  | { kind: "family"; family: FamilyName; id: string }
  | { kind: "ship"; mmsi: number }
  /** An aircraft in the still picture (aircraft/), by its ICAO address. */
  | { kind: "aircraft"; id: string }
  /** A road camera (cameras/), by its Digitraffic station id. */
  | { kind: "camera"; id: string }
  /** A cell of the interference map (gnss/), and where it was clicked (null from a link). */
  | { kind: "cell"; id: string; at: { lat: number; lon: number } | null }
  | { kind: "object"; feed: FeedName; norad: number }
  | { kind: "event"; id: string }
  | { kind: "point"; place: Place };

/** A catalogue object's link names its file, so a number from a link never pulls in a file it is not in. */
const OBJECT_PARAM: Record<FeedName, string> = { catalogue: "object", starlink: "starlink" };
/** The files a link may open. Starlink's is not drawn (it failed the frame gate), so its links open nothing. */
const LINKED_FEEDS: readonly FeedName[] = ["catalogue"];
/** A cell of the interference map: its edge in km, then its axial coordinates on the job's grid. */
const CELL_ID = /^e\d{1,3}:-?\d{1,6},-?\d{1,6}$/;
/** An aircraft's ICAO address as adsb.lol writes it: six hex digits, "~" before one that is not an ICAO address. */
const ICAO = /^~?[0-9a-f]{6}$/;
/** A road camera's Digitraffic station id: "C" and five digits (a view's id has seven, and is never in a link). */
const CAMERA_ID = /^C\d{5}$/;
const NORAD = /^\d{1,7}$/;
/** A ship's (or a search-and-rescue aircraft's) Maritime Mobile Service Identity: nine digits, the first not 0 (those
 * are coast stations and groups, which are not drawn, and a number would drop their zeros). */
const MMSI = /^[1-9]\d{8}$/;

const MAX_HISTORY = 20;
const MAX_NAME = 80;
const SAME_POINT_DEG = 1e-4;
const COORD_DIGITS = 4;

/** A name from a link, made safe to print: control and direction-override characters removed, whitespace
 * collapsed, and cut to ``max`` characters (MAX_NAME for a name) without splitting one in half. */
export function cleanName(text: string, max = MAX_NAME): string {
  const visible = text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ").replace(/\s+/g, " ").trim();
  return Array.from(visible).slice(0, max).join("");
}

export function parseDeepLink(hash: string): Selection | null {
  const [route, query = ""] = hash.split("?", 2);
  if (route !== "#/" && route !== "#" && route !== "") return null;
  const params = new URLSearchParams(query);
  const sat = params.get("sat");
  if (sat !== null) return NORAD.test(sat) ? { kind: "satellite", norad: Number(sat) } : null;
  for (const feed of LINKED_FEEDS) {
    const n = params.get(OBJECT_PARAM[feed]);
    if (n !== null) return NORAD.test(n) ? { kind: "object", feed, norad: Number(n) } : null;
  }
  for (const family of FAMILY_NAMES) {
    const id = params.get(family);
    if (id !== null) return FAMILY_ID.test(id) ? { kind: "family", family, id } : null;
  }
  const ship = params.get("ship");
  if (ship !== null) return MMSI.test(ship) ? { kind: "ship", mmsi: Number(ship) } : null;
  const cell = params.get("cell");
  if (cell !== null) return CELL_ID.test(cell) ? { kind: "cell", id: cell, at: null } : null;
  const aircraft = params.get("aircraft");
  if (aircraft !== null) return ICAO.test(aircraft) ? { kind: "aircraft", id: aircraft } : null;
  const camera = params.get("camera");
  if (camera !== null) return CAMERA_ID.test(camera) ? { kind: "camera", id: camera } : null;
  const event = params.get("event");
  if (event !== null) return EVENT_ID.test(event) ? { kind: "event", id: event } : null;
  const sightId = params.get("sight");
  if (sightId !== null) {
    const sight = /^[a-z-]{1,32}$/.test(sightId) ? sightById(sightId) : undefined;
    return sight ? { kind: "point", place: sightPlace(sight) } : null;
  }
  const latText = params.get("lat"), lonText = params.get("lon");
  if (!latText || !lonText) return null;
  const lat = Number(latText), lon = Number(lonText);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const name = cleanName(params.get("name") ?? "") || `${hemi(lat, "N", "S")} ${hemi(lon, "E", "W")}`;
  return { kind: "point", place: { lat, lon, name } };
}

/** The address that reopens a selection. The visitor's own location is never written into it: the address bar
 * is what gets copied and shared, and the Places drawer promises that location stays in this browser. */
export function deepLink(sel: Selection | null): string {
  if (!sel || (sel.kind === "point" && sel.place.mine)) return "#/";
  if (sel.kind === "satellite") return `#/?sat=${sel.norad}`;
  if (sel.kind === "object") return `#/?${OBJECT_PARAM[sel.feed]}=${sel.norad}`;
  if (sel.kind === "event") return `#/?event=${encodeURIComponent(sel.id)}`;
  if (sel.kind === "family") return `#/?${sel.family}=${encodeURIComponent(sel.id)}`;
  if (sel.kind === "ship") return `#/?ship=${sel.mmsi}`;
  if (sel.kind === "cell") return `#/?cell=${encodeURIComponent(sel.id)}`;
  if (sel.kind === "aircraft") return `#/?aircraft=${encodeURIComponent(sel.id)}`;
  if (sel.kind === "camera") return `#/?camera=${sel.id}`;
  if (sel.place.sight) return `#/?sight=${encodeURIComponent(sel.place.sight)}`;
  const params = new URLSearchParams({ lat: sel.place.lat.toFixed(COORD_DIGITS), lon: sel.place.lon.toFixed(COORD_DIGITS), name: sel.place.name });
  return `#/?${params.toString()}`;
}

export function sameSelection(a: Selection | undefined, b: Selection): boolean {
  if (!a || a.kind !== b.kind) return false;
  if (a.kind === "satellite" && b.kind === "satellite") return a.norad === b.norad;
  if (a.kind === "object" && b.kind === "object") return a.feed === b.feed && a.norad === b.norad;
  if (a.kind === "event" && b.kind === "event") return a.id === b.id;
  if (a.kind === "family" && b.kind === "family") return a.family === b.family && a.id === b.id;
  if (a.kind === "ship" && b.kind === "ship") return a.mmsi === b.mmsi;
  if (a.kind === "cell" && b.kind === "cell") return a.id === b.id;
  if (a.kind === "aircraft" && b.kind === "aircraft") return a.id === b.id;
  if (a.kind === "camera" && b.kind === "camera") return a.id === b.id;
  if (a.kind === "point" && b.kind === "point") {
    return Math.abs(a.place.lat - b.place.lat) < SAME_POINT_DEG && Math.abs(a.place.lon - b.place.lon) < SAME_POINT_DEG
      && (a.place.sight ?? null) === (b.place.sight ?? null);
  }
  return false;
}

export function pushSelection(stack: readonly Selection[], next: Selection): Selection[] {
  if (sameSelection(stack.at(-1), next)) return [...stack];
  return [...stack, next].slice(-MAX_HISTORY);
}

export interface SelectionState {
  current: Selection | null;
  canBack: boolean;
  open: (sel: Selection) => void;
  back: () => void;
  close: () => void;
}

/** The card's history, starting from a deep link if the page was opened with one. The URL follows the card
 * (replaceState, so Back in the browser leaves the page rather than walking cards), and a link pasted into the
 * address bar of an open page opens its card. */
export function useSelection(): SelectionState {
  const [stack, setStack] = useState<Selection[]>(() => {
    const initial = typeof window === "undefined" ? null : parseDeepLink(window.location.hash);
    return initial ? [initial] : [];
  });
  const current = stack.at(-1) ?? null;
  useEffect(() => {
    const url = deepLink(current);
    // With no card, a story's link is the story's to keep (useStoryLink.ts): it plays once its data is in.
    if (!current && parseStoryLink(window.location.hash)) return;
    if (window.location.hash !== url) window.history.replaceState(null, "", url);
  }, [current]);
  useEffect(() => {
    const onHash = () => {
      const linked = parseDeepLink(window.location.hash);
      if (linked) setStack((s) => pushSelection(s, linked));
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const open = useCallback((sel: Selection) => setStack((s) => pushSelection(s, sel)), []);
  const back = useCallback(() => setStack((s) => s.slice(0, -1)), []);
  const close = useCallback(() => setStack([]), []);
  const canBack = stack.length > 1;
  return useMemo(() => ({ current, canBack, open, back, close }), [current, canBack, open, back, close]);
}
