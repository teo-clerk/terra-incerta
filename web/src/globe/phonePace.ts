// A phone draws the same globe with a fraction of a laptop's graphics power, and the running clock asks for a new
// frame without end. Measured on a mid-range Android profile (2026-12-24): at rest the page kept the main thread two
// thirds busy, and a frame's graphics cost was 40 % antialiasing. So on a phone the globe rests at a calm frame rate
// at full sharpness, and gives the whole of its power to the moment the camera moves. Desktops keep what they had.

import { Cartesian3 } from "@cesium/core";
import type { CesiumWidget } from "@cesium/engine";
import { MAX_PIXEL_RATIO } from "./closeIn";

/** A touch screen the size of a phone, upright or on its side. styles/tokens.css draws the panels without the live
 * blur behind them for the same query (a test holds the two together). */
export const PHONE_QUERY = "(pointer: coarse) and (max-width: 500px), (pointer: coarse) and (max-height: 500px)";

export const isPhone = (): boolean => typeof window !== "undefined" && window.matchMedia(PHONE_QUERY).matches;

/** Frames a second while only the clock moves the picture: a satellite then steps under a pixel at the landing view. */
export const RESTING_FPS = 24;
/** Canvas pixels per CSS pixel while the camera moves; at rest it is closeIn.ts's own. */
export const MOVING_PIXEL_RATIO = 1;
/** After the last touch, or once the camera has stopped, the full rate is kept this long. */
export const SETTLE_MS = 400;
/** No antialiasing on a phone: its pixels are small enough, and it was the frame's largest cost. */
export const PHONE_MSAA = 1;

export interface Pace { fps: number | undefined; pixelRatio: number }

/** What a phone draws at: everything it has while touched, and coarser pixels only while the picture itself moves. */
export function paceFor(sinceMoveMs: number, sinceTouchMs: number): Pace {
  const moving = sinceMoveMs < SETTLE_MS;
  return { fps: moving || sinceTouchMs < SETTLE_MS ? undefined : RESTING_FPS, pixelRatio: moving ? MOVING_PIXEL_RATIO : MAX_PIXEL_RATIO };
}

/** A change smaller than this share of the camera's distance is rounding, not movement. */
const STILL = 1e-9;

const TOUCHES = ["pointerdown", "pointermove", "touchmove", "wheel"] as const;
const paces = new WeakMap<CesiumWidget, Pace>();

/** The most canvas pixels per CSS pixel this globe is drawn at now. */
export const pixelRatioCap = (viewer: CesiumWidget): number => paces.get(viewer)?.pixelRatio ?? MAX_PIXEL_RATIO;

/** Paces a phone's globe; on anything else it does nothing. Returns what stops it. */
export function pacePhone(viewer: CesiumWidget, now: () => number = () => performance.now()): () => void {
  if (!isPhone()) return () => {};
  const { canvas, camera, scene } = viewer;
  let moved = Number.NEGATIVE_INFINITY, touched = now();
  // The camera's own place and aim, not Cesium's move events: those also fire when the canvas changes its size, which
  // this file does, so a globe that settled would count as moving again, for ever.
  const place = Cartesian3.clone(camera.positionWC), aim = Cartesian3.clone(camera.directionWC);
  const watch = () => {
    const still = Cartesian3.equalsEpsilon(place, camera.positionWC, STILL) && Cartesian3.equalsEpsilon(aim, camera.directionWC, STILL);
    if (!still) moved = now();
    Cartesian3.clone(camera.positionWC, place);
    Cartesian3.clone(camera.directionWC, aim);
    apply();
  };
  const apply = () => {
    const pace = paceFor(now() - moved, now() - touched);
    paces.set(viewer, pace);
    if (viewer.targetFrameRate !== pace.fps) (viewer as { targetFrameRate: number | undefined }).targetFrameRate = pace.fps;
  };
  const touch = () => { touched = now(); apply(); };
  // Runs on every turn of the loop, drawn or not, so the pace settles by itself.
  const unwatch = scene.preUpdate.addEventListener(watch);
  const options: AddEventListenerOptions = { passive: true };
  for (const type of TOUCHES) canvas.addEventListener(type, touch, options);
  apply();
  return () => {
    unwatch();
    for (const type of TOUCHES) canvas.removeEventListener(type, touch, options);
    paces.delete(viewer);
  };
}
