// Camera flights that land a point where it can be seen: in the middle of the part of the globe that the phone's
// card sheet and the search and tabs leave uncovered, or on a wider screen the card and an open drawer (framing.ts
// has the geometry).

import { Cartesian3, Math as CesiumMath, FixedFrameTransforms, Matrix4, PerspectiveFrustum } from "@cesium/core";
import { SceneTransforms, type CesiumWidget } from "@cesium/engine";
import { bandLift, bandShift, groundAngle, liftAngle, obliqueView, type Vec3 } from "./framing";

/**
 * Matches the one-sheet layout in styles/narrow.css (and globe.css), where the card and the drawer share one bottom
 * sheet: phones and portrait tablets. Wider than this, the search column (380 px) and the card (410 px) fit side by
 * side with their gutters; narrower, they would overlap each other and the globe's middle. A unit test keeps the
 * stylesheets' breakpoint equal to this one.
 */
export const ONE_SHEET_QUERY = "(max-width: 840px)";

/** Never put the camera nearer a pole than this when moving it to lift a point up the view. */
const MAX_CAMERA_LAT = 89;
/** A wide screen's card is at most this wide (styles/globe.css, --card-w), one gutter from the canvas's right edge. */
export const CARD_MAX_PX = 410;

/** Moving the camera east or west near a pole: never divide by a parallel shorter than this share of the equator. */
const MIN_PARALLEL_SHARE = 0.1;

interface Band { width: number; height: number; top: number; bottom: number; left: number; right: number }

/** What the flight's caller knows the page is about to do, which the page has not drawn yet. */
export interface Landing {
  /** The open drawer closes as the flight starts (a place worth a look closes it to show its key), so it covers nothing. */
  drawerClosing?: boolean;
  /** A new card is about to replace the open one, at the stylesheet's own height. */
  freshCard?: boolean;
}

/**
 * The band of the canvas (px from its top) that nothing covers once a card is open. The canvas runs on under the
 * header, so the band starts below it. On a wide screen the card and the drawer sit to the sides of the
 * globe's middle, so that is the whole band. On a phone the search and tabs cover more of the top, and the card's
 * sheet rises from the canvas's bottom edge: as tall as the open card is (its snap), or, with no card open yet, the
 * share of the window's height that styles/narrow.css gives a new card as --sheet-h. On a wider screen the band runs
 * between an open drawer's right edge and the card's left edge.
 */
function uncoveredBand(viewer: CesiumWidget, landing: Landing): Band {
  const canvas = viewer.canvas.getBoundingClientRect();
  const below = (el: Element | null | undefined) => (el ? Math.max(0, el.getBoundingClientRect().bottom - canvas.top) : 0);
  const whole = { width: canvas.width, height: canvas.height, top: below(document.querySelector(".topbar")), bottom: canvas.height, left: 0, right: canvas.width };
  const wrap = viewer.container.closest(".globe-wrap");
  if (!wrap) return whole;
  if (!window.matchMedia(ONE_SHEET_QUERY).matches) return { ...whole, ...sides(wrap, canvas, landing) };
  const card = landing.freshCard ? null : wrap.querySelector(".card");
  // The computed height, not the drawn box: a card sliding in is moved by a transform, not resized.
  const sheet = card ? parseFloat(getComputedStyle(card).height) : (parseFloat(getComputedStyle(wrap).getPropertyValue("--sheet-h")) / 100) * window.innerHeight;
  if (!(sheet > 0)) return whole;
  return { ...whole, top: Math.max(whole.top, below(wrap.querySelector(".hud-tabs"))), bottom: canvas.height - sheet };
}

/**
 * The strip (px from the canvas's left) between an open drawer and the card, on a wide screen. Edges come from the
 * drawn box and the laid-out width: a panel growing in is scaled by a transform (the card from its right edge, the
 * drawer from its top centre), so the box alone would be narrow for a moment. A drawer not drawn (display: none) has
 * no width and covers nothing. A thin strip (a drawer and a card open on a screen just wider than the one-sheet
 * layout) is still the only globe in sight, so the place goes there rather than under a panel.
 * Every flight opens a card, and a press flies in the same event that opens it, before the card is drawn: with no
 * card yet, the band leaves room for the one the stylesheet will draw.
 */
function sides(wrap: Element, canvas: DOMRect, landing: Landing): { left: number; right: number } {
  const drawer = landing.drawerClosing ? null : wrap.querySelector<HTMLElement>("#drawer");
  const card = wrap.querySelector<HTMLElement>(".card");
  const box = drawer && drawer.offsetWidth > 0 ? drawer.getBoundingClientRect() : null;
  const left = box && drawer ? (box.left + box.right) / 2 + drawer.offsetWidth / 2 - canvas.left : 0;
  const gutter = parseFloat(getComputedStyle(wrap).getPropertyValue("--gutter")) || 0;
  const right = card && card.offsetWidth > 0
    ? card.getBoundingClientRect().right - card.offsetWidth - canvas.left
    : canvas.width - gutter - Math.min(CARD_MAX_PX, canvas.width - 2 * gutter);
  return { left: Math.max(0, left), right: Math.min(canvas.width, right) };
}

/** The band of the canvas the landing globe has to itself: below the header on a wide screen (the search, tabs
 * and clock sit in the corners); on a phone, below the clock, which sits under the full-width search and tabs. */
export function landingBand(viewer: CesiumWidget): { height: number; top: number; bottom: number } {
  const canvas = viewer.canvas.getBoundingClientRect();
  const below = (el: Element | null | undefined) => (el ? Math.max(0, el.getBoundingClientRect().bottom - canvas.top) : 0);
  const top = below(document.querySelector(".topbar"));
  const wrap = viewer.container.closest(".globe-wrap");
  if (!wrap || !window.matchMedia(ONE_SHEET_QUERY).matches) return { height: canvas.height, top, bottom: canvas.height };
  return { height: canvas.height, top: Math.max(top, below(wrap.querySelector(".hud-tabs")), below(wrap.querySelector(".clock-pill"))), bottom: canvas.height };
}

/** How far (radians) the camera must look below a point, and beside it, for it to show in the middle of the
 * uncovered band. The pixels are square, so one focal length (from the vertical field of view) serves both. */
function aimFor(viewer: CesiumWidget, landing: Landing = {}): { lift: number; side: number } {
  const band = uncoveredBand(viewer, landing);
  const frustum = viewer.camera.frustum;
  const fovy = (frustum instanceof PerspectiveFrustum ? frustum.fovy : undefined) ?? CesiumMath.PI_OVER_THREE;
  return {
    lift: liftAngle(bandLift(band.height, band.top, band.bottom), band.height, fovy),
    side: liftAngle(bandShift(band.width, band.left, band.right), band.height, fovy),
  };
}

/** Fly to look straight down on a point from ``height`` metres, north up. */
export function flyOver(viewer: CesiumWidget, lon: number, lat: number, height: number, duration: number, landing: Landing = {}): void {
  // Looking straight down with north up, the camera moves south so the point shows higher up the view, and east so it
  // shows left of the middle (west for right).
  const aim = aimFor(viewer, landing);
  const theta = groundAngle(height, aim.lift) ?? 0;
  const cameraLat = theta > 0 ? Math.max(-MAX_CAMERA_LAT, lat - CesiumMath.toDegrees(theta)) : lat;
  const phi = groundAngle(height, aim.side) ?? 0;
  const parallel = Math.max(MIN_PARALLEL_SHARE, Math.cos(CesiumMath.toRadians(lat)));
  const cameraLon = CesiumMath.negativePiToPi(CesiumMath.toRadians(lon) - phi / parallel);
  viewer.camera.flyTo({
    destination: Cartesian3.fromRadians(cameraLon, CesiumMath.toRadians(cameraLat), height),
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
export function flyOblique(viewer: CesiumWidget, shot: ObliqueShot, duration: number, landing: Landing = {}): void {
  const aim = aimFor(viewer, landing);
  const view = obliqueView(CesiumMath.toRadians(shot.headingDeg), CesiumMath.toRadians(shot.pitchDeg), shot.rangeKm * 1000, aim.lift, aim.side);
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

/** A touched point nearer than this (px) to the edge of what the sheet leaves uncovered is moved to its middle. */
const SHEET_CLEAR_PX = 32;
/** Steeper than this the view counts as looking straight down, and stays so. */
const LOOKING_DOWN = CesiumMath.toRadians(-70);

/**
 * On a phone, a touched point whose card is about to rise over it slides up to where it can still be seen, from the
 * same height and at the same angle. A point already in the clear, and any point on a wider screen, moves nothing.
 */
export function keepInSight(viewer: CesiumWidget, lon: number, lat: number, duration: number): void {
  if (!window.matchMedia(ONE_SHEET_QUERY).matches) return;
  const landing: Landing = { freshCard: true };
  const band = uncoveredBand(viewer, landing);
  const point = Cartesian3.fromDegrees(lon, lat);
  const at = SceneTransforms.worldToWindowCoordinates(viewer.scene, point);
  if (at && at.y > band.top + SHEET_CLEAR_PX && at.y < band.bottom - SHEET_CLEAR_PX) return;
  const { heading, pitch, positionCartographic } = viewer.camera;
  if (pitch <= LOOKING_DOWN) { flyOver(viewer, lon, lat, positionCartographic.height, duration, landing); return; }
  flyOblique(viewer, { lon, lat, groundM: 0, headingDeg: CesiumMath.toDegrees(heading), pitchDeg: CesiumMath.toDegrees(pitch),
    rangeKm: Cartesian3.distance(viewer.camera.positionWC, point) / 1000 }, duration, landing);
}
