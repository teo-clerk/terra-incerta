// What the live picture's sessions share, a point's one scene (useScene) and a fire's two (usePair): the byte meter
// handed to the card a few times a second, views laid on the globe so the old one stays until the new one has
// loaded, pictures the clock has not reached kept hidden, and Cesium's ground atmosphere kept off them.

import { ImageryLayer, type CesiumWidget, type ImageryProvider } from "@cesium/engine";
import { useEffect } from "react";
import { whenLoaded } from "../globe/swap";
import type { Mode } from "./bands";
import { VisitAllowance } from "./budget";
import { regionAround } from "./stac";

/** Tile errors before the picture is reported as failing. */
export const FAILING_AFTER = 5;
/** A second's grace: the clock round-trips through Cesium's Julian dates, which can land a fraction of a
 * millisecond before a catalogue time like 10:09:09.059 that it was set to exactly. */
export const CLOCK_GRACE_MS = 1000;
/** The card's byte meter is redrawn at most this often (the whole globe view re-renders with it). */
const PROGRESS_MS = 250;
/** A view still loading after this long replaces the old one anyway, filling in as its tiles arrive. */
const SWAP_TIMEOUT_MS = 10_000;

/** A pause before a session asks anything, so flicking through places sends nothing for those passed over. */
export const START_DELAY_MS = 400;

/** Starts a session after the pause; returns what stops it, whether or not it has started. */
export function startLater(start: () => () => void, delayMs = START_DELAY_MS): () => void {
  let stop: (() => void) | null = null;
  const timer = setTimeout(() => { stop = start(); }, delayMs);
  return () => { clearTimeout(timer); stop?.(); };
}

/** The visit's bytes across every place, point or fire. */
export const VISIT = new VisitAllowance();

/** What the card says when the visit has read all it may. */
export const visitSpentText = (bytes: number) =>
  `this visit has read ${Math.round(bytes / (1024 * 1024))} MB of pictures, all this page allows itself in one visit; reload it to start again`;

export { CREDIT } from "./credit";

export interface SceneProgress {
  bytes: number;
  requests: number;
  budget: number;
  tiles: number;
  /** Metres per pixel of the finest overview drawn so far (tiles finish out of order, so not the last). */
  finestM: number | null;
  /** Catalogue sizes of the files read so far, for "out of 290 MB in 2 files". */
  files: number[];
  failing: boolean;
  budgetHit: boolean;
}

export const NO_PROGRESS: SceneProgress = { bytes: 0, requests: 0, budget: 0, tiles: 0, finestM: null, files: [], failing: false, budgetHit: false };

export const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** What a session's tiles say for the meter; null before any scene is laid. */
export type TileTally = { files: number[]; tiles: number; finestM: number | null };

const sameNumbers = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Progress patches gathered and handed to the card a few times a second. */
export function progressPublisher(report: (f: (p: SceneProgress) => SceneProgress) => void, tally: () => TileTally | null) {
  let timer = 0;
  let latest: Partial<SceneProgress> = {};
  const flush = () => {
    timer = 0;
    const patch = latest, t = tally();
    latest = {};
    report((prev) => {
      const files = t?.files ?? prev.files;
      const next = { ...prev, ...patch, tiles: t?.tiles ?? prev.tiles, finestM: t?.finestM ?? prev.finestM,
        files: sameNumbers(files, prev.files) ? prev.files : files };
      // Nothing new: the same object, so the card and the globe view are not drawn again.
      return (Object.keys(next) as (keyof SceneProgress)[]).every((k) => next[k] === prev[k]) ? prev : next;
    });
  };
  return {
    publish: (patch: Partial<SceneProgress> = {}) => {
      latest = { ...latest, ...patch };
      if (!timer) timer = window.setTimeout(flush, PROGRESS_MS);
    },
    stop: () => window.clearTimeout(timer),
  };
}

/** A picture taken after the clock's moment is not drawn. */
export const hiddenAt = (clockMs: number, takenMs: number): boolean => clockMs + CLOCK_GRACE_MS < takenMs;

/** When each layer's picture was taken, so the clock can hide it. */
const TAKEN = new WeakMap<ImageryLayer, number>();

/** A layer for a picture taken at ``takenMs``, hidden from the start (before it is added, so it never draws for a
 * frame) while the clock is before that moment. */
export function pictureLayer(provider: ImageryProvider, takenMs: number, clockMs: number): ImageryLayer {
  const il = new ImageryLayer(provider);
  TAKEN.set(il, takenMs);
  il.show = !hiddenAt(clockMs, takenMs);
  return il;
}

/** The layers a session has on the globe: the view's, and the views being replaced until it has loaded. */
export type Shown = { layers: ImageryLayer[]; displaced: ImageryLayer[]; mode: Mode | null; show: ((mode: Mode) => void) | null };
export const nothingShown = (): Shown => ({ layers: [], displaced: [], mode: null, show: null });

/** Every layer shown or being replaced follows the clock, or a hidden picture would linger while a new view waits. */
export function followClock(shown: Shown, clockMs: number): void {
  for (const il of [...shown.layers, ...shown.displaced]) {
    if (il.isDestroyed()) continue;
    const show = !hiddenAt(clockMs, TAKEN.get(il) ?? 0);
    // Called on every clock tick: only a change is written.
    if (il.show !== show) il.show = show;
  }
}

/** The box a search sends, as a key: clicks inside the same box keep the same pictures and the bytes already read. */
export function boxKey(lat: number, lon: number, sizeKm?: number): string {
  const r = regionAround(lat, lon, sizeKm);
  return `${r.west},${r.south},${r.east},${r.north}`;
}

/** Lays a view on the globe. The views it replaces stay underneath until the newest one has loaded (however fast
 * the visitor switches), so changing view never blanks the place. */
export function viewSwapper(viewer: CesiumWidget, shown: Shown, make: (mode: Mode) => ImageryLayer[]) {
  let cancelWait = () => {};
  const dropDisplaced = () => {
    if (!viewer.isDestroyed()) for (const il of shown.displaced) viewer.imageryLayers.remove(il, true);
    shown.displaced = [];
  };
  return {
    show(mode: Mode) {
      cancelWait();
      const old = shown.layers;
      const made = make(mode);
      shown.layers = made;
      shown.mode = mode;
      shown.displaced = [...shown.displaced, ...old];
      for (const il of made) viewer.imageryLayers.add(il);
      // A hidden view loads nothing, and the ones it replaces are hidden too: nothing to wait for.
      if (!made.some((il) => il.show)) { dropDisplaced(); return; }
      cancelWait = whenLoaded(viewer.scene.globe, () => { cancelWait = () => {}; dropDisplaced(); }, SWAP_TIMEOUT_MS);
    },
    stop() { cancelWait(); dropDisplaced(); },
  };
}

/** A layer list reloaded underneath (the registry) must not cover the picture; returns the unsubscribe. */
export function keepOnTop(viewer: CesiumWidget, shown: Shown): () => void {
  return viewer.imageryLayers.layerAdded.addEventListener(() => {
    if (viewer.isDestroyed()) return;
    // A view of two layers is added one at a time: the second is not in the list yet when the first arrives.
    for (const il of shown.layers) if (viewer.imageryLayers.contains(il)) viewer.imageryLayers.raiseToTop(il);
  });
}

/** Takes the session's layers off the globe. */
export function clearShown(viewer: CesiumWidget, shown: Shown): void {
  if (!viewer.isDestroyed()) for (const il of [...shown.layers, ...shown.displaced]) viewer.imageryLayers.remove(il, true);
  Object.assign(shown, nothingShown());
}

/** Camera distances from the Earth's centre (as Cesium's globe shader measures them) below which the picture is shown
 * clear, and above which the atmosphere and the night side are drawn in full again, with a blend between. */
const CLEAR_BELOW_M = 6_378_137 + 400_000;
const CLEAR_ABOVE_M = 6_378_137 + 1_200_000;

/** Cesium draws its ground atmosphere through an exposure curve (1 − e^(−2c)) that lifts dark ground and dims bright
 * ground, and tints near tiles with fog: over the picture that washes it out by a third and puts its colours off the
 * key's. So while the picture is on screen, below 400 km neither is drawn and the picture shows the data's own
 * colours. Both are dialled out with uniforms: the lighting fade (which also gates the atmosphere; the globe itself
 * lifts it only below 350 km, where the city lights step aside) and the fog's visual density. Switching the atmosphere or the fog off
 * instead changes the globe's shader for every tile on screen: five programs compiled at once, about 0.2 s with the
 * page stopped, just as the picture is laid. Day and night shading fades out below 400 km too; the picture sets the
 * clock to its own daylight moment, where that shading is 1 anyway. The values they had are put back. */
export function useGroundClear(viewer: CesiumWidget | null, on: boolean): void {
  useEffect(() => {
    if (!viewer || !on) return;
    return holdGroundClear(viewer);
  }, [viewer, on]);
}

type Cleared = { holders: number; was: { out: number; in: number; fog: number } };
const CLEARED = new WeakMap<CesiumWidget, Cleared>();

/** Clears the ground for one holder and returns its release. The values are saved by the first holder and put back
 * by the last, so two pictures that overlap (a point's and a fire's) never put back each other's cleared values. */
export function holdGroundClear(viewer: CesiumWidget): () => void {
  const { globe, fog } = viewer.scene;
  const held = CLEARED.get(viewer) ?? { holders: 0, was: { out: globe.lightingFadeOutDistance, in: globe.lightingFadeInDistance, fog: fog.visualDensityScalar } };
  held.holders += 1;
  CLEARED.set(viewer, held);
  globe.lightingFadeOutDistance = CLEAR_BELOW_M;
  globe.lightingFadeInDistance = CLEAR_ABOVE_M;
  fog.visualDensityScalar = 0;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    held.holders -= 1;
    if (held.holders > 0) return;
    CLEARED.delete(viewer);
    if (viewer.isDestroyed()) return;
    globe.lightingFadeOutDistance = held.was.out;
    globe.lightingFadeInDistance = held.was.in;
    fog.visualDensityScalar = held.was.fog;
  };
}
