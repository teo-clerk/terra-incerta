// The globe camera as a story's pose (stories/camera.ts): read in degrees and metres, and set in one step. Setting
// the view fires no pointer events, so the player can tell its own camera moves from the visitor's drag.

import { Cartesian3, Math as CesiumMath } from "@cesium/core";
import { PerspectiveFrustum, type CesiumWidget } from "@cesium/engine";
import { EARTH_RADIUS_M, fitInBand, landingPitch, type Rect } from "../globe/framing";
import { ONE_SHEET_QUERY } from "../globe/flight";
import { metresPerDegreeLon } from "../sentinel2/grid";
import { regionAround } from "../sentinel2/stac";
import { normalizeLongitude, type Pose } from "./camera";

export function poseOf(viewer: CesiumWidget): Pose {
  const { camera } = viewer;
  const at = camera.positionCartographic;
  return {
    lat: CesiumMath.toDegrees(at.latitude), lon: CesiumMath.toDegrees(at.longitude), alt: at.height,
    heading: CesiumMath.toDegrees(camera.heading), pitch: CesiumMath.toDegrees(camera.pitch), roll: CesiumMath.toDegrees(camera.roll),
  };
}

export function setPose(viewer: CesiumWidget, p: Pose): void {
  viewer.camera.setView({
    destination: Cartesian3.fromDegrees(p.lon, p.lat, p.alt),
    orientation: { heading: CesiumMath.toRadians(p.heading), pitch: CesiumMath.toRadians(p.pitch), roll: CesiumMath.toRadians(p.roll) },
  });
}

/** Metres per degree of latitude, near enough for an offset of a few kilometres. */
const METRES_PER_DEGREE_LAT = 111_320;
/** The gap kept between the story's panel and the pictures. */
const PANEL_GAP_PX = 8;

/** The part of the canvas the story's panel and the chrome leave uncovered (px from the canvas's top-left): below the
 * header, and on a phone below the search, tabs and clock and above the panel's tallest (styles/story.css caps it);
 * on a wider screen left of the panel. Measured when the story is built, while its panel's slot is on the page. */
function storyBand(viewer: CesiumWidget): Rect {
  const canvas = viewer.canvas.getBoundingClientRect();
  const below = (el: Element | null) => (el ? Math.max(0, el.getBoundingClientRect().bottom - canvas.top) : 0);
  const wrap = viewer.container.closest(".globe-wrap");
  const slot = wrap?.querySelector(".story-slot") ?? null;
  const whole = { left: 0, top: below(document.querySelector(".topbar")), right: canvas.width, bottom: canvas.height };
  if (!wrap || !slot) return whole;
  if (window.matchMedia(ONE_SHEET_QUERY).matches) {
    // The cap is a share of the globe's height (a computed max-height keeps its percentage), or a length.
    const cap = getComputedStyle(slot).maxHeight;
    const tallest = cap.endsWith("%") ? (parseFloat(cap) / 100) * (wrap as HTMLElement).clientHeight : parseFloat(cap);
    const panelTop = canvas.height - (Number.isFinite(tallest) ? tallest : canvas.height / 2) - PANEL_GAP_PX * 2;
    const top = Math.max(whole.top, below(wrap.querySelector(".hud-tabs")), below(wrap.querySelector(".clock-dock")));
    return { ...whole, top, bottom: Math.max(top + 1, panelTop) };
  }
  return { ...whole, right: Math.max(1, slot.getBoundingClientRect().left - canvas.left - PANEL_GAP_PX) };
}

/** Where the camera looks straight down on a box (degrees; its east may pass 180°), so the whole box shows beside the
 * story's panel on this screen, not under it (as "Fly in" frames a picture beside the card, globe/flight.ts). Flat
 * ground is assumed: over a storm's thousand kilometres the Earth's curve only makes the box look smaller. */
export function viewOver(viewer: CesiumWidget, r: { west: number; south: number; east: number; north: number }): { lat: number; lon: number; alt: number } {
  const mid = (r.north + r.south) / 2;
  const box = { widthM: (r.east - r.west) * metresPerDegreeLon(mid), heightM: (r.north - r.south) * METRES_PER_DEGREE_LAT };
  const frustum = viewer.camera.frustum;
  const fov = frustum instanceof PerspectiveFrustum && frustum.fov !== undefined ? frustum.fov : Math.PI / 3;
  const canvas = { width: viewer.canvas.clientWidth, height: viewer.canvas.clientHeight };
  const f = fitInBand(box, canvas, storyBand(viewer), fov);
  return {
    lat: Math.max(-89, Math.min(89, (r.north + r.south) / 2 + f.northM / METRES_PER_DEGREE_LAT)),
    lon: normalizeLongitude((r.east + r.west) / 2 + f.eastM / metresPerDegreeLon(mid)),
    alt: f.alt,
  };
}

/** The share of the room beside the panel that the whole Earth's disc spans. */
const DISC_SHARE = 0.9;

/** The whole Earth's disc beside the story's panel, centred on a point: the camera above it at the height where the
 * disc fills the band's height (or the room either side of the canvas's middle, where the disc's centre stays), tilted
 * past straight down so the centre shows in the band's middle, as the landing view is (framing.ts, landingPitch). A
 * box this size cannot be framed flat (viewOver): looking straight down, the Earth's centre is always the canvas's. */
export function discBeside(viewer: CesiumWidget, lat: number, lon: number): Pose {
  const band = storyBand(viewer);
  const width = viewer.canvas.clientWidth, height = viewer.canvas.clientHeight;
  const frustum = viewer.camera.frustum;
  const fovy = (frustum instanceof PerspectiveFrustum ? frustum.fovy : undefined) ?? Math.PI / 3;
  const focal = height / 2 / Math.tan(fovy / 2);
  const middle = width / 2;
  const room = Math.min((band.bottom - band.top) / 2, band.right > middle ? band.right - middle : Infinity, middle > band.left ? middle - band.left : Infinity);
  const alpha = Math.atan(Math.max(20, DISC_SHARE * room) / focal);
  return {
    lat: Math.max(-89, Math.min(89, lat)), lon: normalizeLongitude(lon), alt: EARTH_RADIUS_M / Math.sin(alpha) - EARTH_RADIUS_M,
    heading: 0, pitch: CesiumMath.toDegrees(landingPitch(height, band.top, band.bottom, fovy)), roll: 0,
  };
}

/** The 10 m pictures' box around a point, looked at beside the panel. */
export const pictureView = (viewer: CesiumWidget, lat: number, lon: number) => viewOver(viewer, regionAround(lat, lon));
