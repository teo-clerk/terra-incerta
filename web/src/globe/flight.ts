// Camera flights that land a point where it can be seen: in the middle of the part of the globe that the phone's
// card sheet and the search and tabs leave uncovered (framing.ts has the geometry).

import { Cartesian3, Math as CesiumMath, FixedFrameTransforms, Matrix4, PerspectiveFrustum } from "@cesium/core";
import type { CesiumWidget } from "@cesium/engine";
import { bandLift, groundAngle, liftAngle, obliqueView, type Vec3 } from "./framing";

/** Matches the phone layout in styles/narrow.css, where the card and the drawer share one bottom sheet. */
export const ONE_SHEET_QUERY = "(max-width: 760px)";

/** Never put the camera nearer a pole than this when moving it to lift a point up the view. */
const MAX_CAMERA_LAT = 89;

/**
 * The band of the canvas (px from its top) that nothing covers once a card is open. The canvas runs on under the
 * glass header, so the band starts below it. On a wide screen the card and the drawer sit to the sides of the
 * globe's middle, so that is the whole band. On a phone the search and tabs cover more of the top, and the card's
 * sheet rises from the canvas's bottom edge: as tall as the open card is (its snap), or, with no card open yet, the
 * share of the window's height that styles/narrow.css gives a new card as --sheet-h.
 */
function uncoveredBand(viewer: CesiumWidget): { height: number; top: number; bottom: number } {
  const canvas = viewer.canvas.getBoundingClientRect();
  const below = (el: Element | null | undefined) => (el ? Math.max(0, el.getBoundingClientRect().bottom - canvas.top) : 0);
  const whole = { height: canvas.height, top: below(document.querySelector(".topbar")), bottom: canvas.height };
  const wrap = viewer.container.closest(".globe-wrap");
  if (!wrap || !window.matchMedia(ONE_SHEET_QUERY).matches) return whole;
  const card = wrap.querySelector(".card");
  // The computed height, not the drawn box: a card sliding in is moved by a transform, not resized.
  const sheet = card ? parseFloat(getComputedStyle(card).height) : (parseFloat(getComputedStyle(wrap).getPropertyValue("--sheet-h")) / 100) * window.innerHeight;
  if (!(sheet > 0)) return whole;
  return { height: canvas.height, top: Math.max(whole.top, below(wrap.querySelector(".hud-tabs"))), bottom: canvas.height - sheet };
}

/** The band of the canvas the landing globe has to itself: below the glass header on a wide screen (the search, tabs
 * and clock sit in the corners); on a phone, below the clock, which sits under the full-width search and tabs. */
export function landingBand(viewer: CesiumWidget): { height: number; top: number; bottom: number } {
  const canvas = viewer.canvas.getBoundingClientRect();
  const below = (el: Element | null | undefined) => (el ? Math.max(0, el.getBoundingClientRect().bottom - canvas.top) : 0);
  const top = below(document.querySelector(".topbar"));
  const wrap = viewer.container.closest(".globe-wrap");
  if (!wrap || !window.matchMedia(ONE_SHEET_QUERY).matches) return { height: canvas.height, top, bottom: canvas.height };
  return { height: canvas.height, top: Math.max(top, below(wrap.querySelector(".hud-tabs")), below(wrap.querySelector(".clock-pill"))), bottom: canvas.height };
}

/** How far (radians) the camera must look below a point for it to show in the middle of the uncovered band. */
function liftFor(viewer: CesiumWidget): number {
  const band = uncoveredBand(viewer);
  const frustum = viewer.camera.frustum;
  const fovy = (frustum instanceof PerspectiveFrustum ? frustum.fovy : undefined) ?? CesiumMath.PI_OVER_THREE;
  return liftAngle(bandLift(band.height, band.top, band.bottom), band.height, fovy);
}

/** Fly to look straight down on a point from ``height`` metres, north up. */
export function flyOver(viewer: CesiumWidget, lon: number, lat: number, height: number, duration: number): void {
  // Looking straight down with north up, the camera moves south so the point shows higher up the view.
  const theta = groundAngle(height, liftFor(viewer)) ?? 0;
  const cameraLat = theta > 0 ? Math.max(-MAX_CAMERA_LAT, lat - CesiumMath.toDegrees(theta)) : lat;
  viewer.camera.flyTo({
    destination: Cartesian3.fromDegrees(lon, cameraLat, height),
    orientation: { heading: 0, pitch: -CesiumMath.PI_OVER_TWO, roll: 0 },
    duration,
  });
}

export interface ObliqueShot {
  lon: number;
  lat: number;
  /** Height (m) of the ground looked at. */
  groundM: number;
  headingDeg: number;
  pitchDeg: number;
  rangeKm: number;
}

/** Fly to look at a point at an angle, from ``rangeKm`` away. */
export function flyOblique(viewer: CesiumWidget, shot: ObliqueShot, duration: number): void {
  const view = obliqueView(CesiumMath.toRadians(shot.headingDeg), CesiumMath.toRadians(shot.pitchDeg), shot.rangeKm * 1000, liftFor(viewer));
  const frame = FixedFrameTransforms.eastNorthUpToFixedFrame(Cartesian3.fromDegrees(shot.lon, shot.lat, shot.groundM));
  const vec = (v: Vec3) => new Cartesian3(v[0], v[1], v[2]);
  viewer.camera.flyTo({
    destination: Matrix4.multiplyByPoint(frame, vec(view.offset), new Cartesian3()),
    orientation: {
      direction: Matrix4.multiplyByPointAsVector(frame, vec(view.direction), new Cartesian3()),
      up: Matrix4.multiplyByPointAsVector(frame, vec(view.up), new Cartesian3()),
    },
    duration,
  });
}
