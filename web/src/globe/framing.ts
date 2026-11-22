// Framing a point in the part of the globe the visitor can see. On a phone the card's sheet covers the lower half of
// the canvas and the search and tabs cover its top, so a point framed in the canvas's middle would sit under the
// sheet; on a wider screen the card covers the right of the canvas, and an open drawer its left. This is the plain
// geometry (tested in framing.test.ts); flight.ts points the camera with it.

export const EARTH_RADIUS_M = 6_371_000;

export type Vec3 = readonly [number, number, number];

const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** How far (px) the middle of the uncovered band, from ``top`` to ``bottom`` px, sits above the middle of a canvas
 * this tall; nothing when no band is left. */
export function bandLift(canvasHeight: number, top: number, bottom: number): number {
  if (!(bottom > top)) return 0;
  return canvasHeight / 2 - (top + bottom) / 2;
}

/** How far (px) the middle of the uncovered strip, from ``left`` to ``right`` px, sits right of the middle of a canvas
 * this wide (negative: left of it); nothing when no strip is left. */
export function bandShift(canvasWidth: number, left: number, right: number): number {
  if (!(right > left)) return 0;
  return (left + right) / 2 - canvasWidth / 2;
}

/** The angle (radians) between the view's middle and a point ``lift`` px above it, for a vertical field of view of
 * ``fovy`` radians over a canvas this tall. */
export function liftAngle(lift: number, canvasHeight: number, fovy: number): number {
  if (!(canvasHeight > 0) || !(fovy > 0)) return 0;
  const focal = canvasHeight / 2 / Math.tan(fovy / 2);
  return Math.atan2(lift, focal);
}

/**
 * An oblique view of a point, in the point's local east-north-up frame: where the camera stands relative to the
 * point (``range`` back along the line of sight given by heading, from north, and pitch, negative looking down), and
 * the camera's direction and up, turned down by ``lift`` radians so the point shows that much above the middle, then
 * turned aside by ``side`` radians so it shows that much right of the middle (negative: left).
 */
export function obliqueView(heading: number, pitch: number, range: number, lift: number, side = 0): { offset: Vec3; direction: Vec3; up: Vec3 } {
  const [sh, ch, sp, cp] = [Math.sin(heading), Math.cos(heading), Math.sin(pitch), Math.cos(pitch)];
  const look: Vec3 = [sh * cp, ch * cp, sp];
  const up: Vec3 = [-sh * sp, -ch * sp, cp];
  const [sl, cl] = [Math.sin(lift), Math.cos(lift)];
  const lifted = add(scale(look, cl), scale(up, -sl));
  const liftedUp = add(scale(up, cl), scale(look, sl));
  // Turning about the camera's own up: looking left of the point puts it right of the middle.
  const [ss, cs] = [Math.sin(side), Math.cos(side)];
  const right = cross(lifted, liftedUp);
  return { offset: scale(look, -range), direction: add(scale(lifted, cs), scale(right, -ss)), up: liftedUp };
}

/**
 * For a camera looking straight down from ``height`` metres, the angle at the Earth's centre between the point under
 * the camera and the point seen ``angle`` radians off the view's middle (the triangle of centre, camera and point);
 * null when that line of sight misses the Earth.
 */
export function groundAngle(height: number, angle: number, radius = EARTH_RADIUS_M): number | null {
  const s = ((radius + height) / radius) * Math.sin(angle);
  if (Math.abs(s) >= 1) return null;
  return Math.asin(s) - angle;
}

/** The landing view's Earth spans this share of a landscape window's height… */
export const HOME_SHARE_OF_HEIGHT = 0.8;
/** …and this share of a portrait window's width: a little wider than a phone, so it still reads as large. */
export const HOME_SHARE_OF_WIDTH = 1.15;

/**
 * The camera height, looking at the Earth's centre, at which the whole Earth fills the landing view: its diameter is
 * ``HOME_SHARE_OF_HEIGHT`` of a landscape window's height, or ``HOME_SHARE_OF_WIDTH`` of a portrait window's width.
 * A sphere's silhouette is the cone of half-angle α = asin(R / d) around the line to its centre, so its diameter on
 * screen is that share of the side when tan α is that share of the half field of view's tangent across the side.
 * Cesium's ``fov`` spans the longer side. Null for a window with no size or a field of view that is not one.
 */
export function homeHeight(width: number, height: number, fov: number, radius = EARTH_RADIUS_M): number | null {
  if (!(width > 0) || !(height > 0) || !(fov > 0) || !(fov < Math.PI)) return null;
  const aspect = width / height;
  const halfTan = Math.tan(fov / 2);
  const tanAlpha = aspect >= 1 ? HOME_SHARE_OF_HEIGHT * (halfTan / aspect) : HOME_SHARE_OF_WIDTH * (halfTan * aspect);
  return radius / Math.sin(Math.atan(tanAlpha)) - radius;
}

/** The landing view's pitch (radians, −π/2 straight down): looking at the Earth's centre with north up, tilted north
 * just enough that the centre shows in the middle of the band (px from the canvas's top) the chrome leaves uncovered. */
export function landingPitch(canvasHeight: number, top: number, bottom: number, fovy: number): number {
  return -Math.PI / 2 - liftAngle(bandLift(canvasHeight, top, bottom), canvasHeight, fovy);
}

/** The camera height, looking straight down, at which a strip ``widthM`` wide fills the view's width (with a
 * margin). Cesium's ``fov`` is horizontal on a wide view and vertical on a tall one, where the width sees less. */
export function heightToFit(widthM: number, fov: number, aspect: number, margin = 1.15): number {
  const across = aspect >= 1 ? fov : 2 * Math.atan(Math.tan(fov / 2) * aspect);
  return (widthM / 2 / Math.tan(across / 2)) * margin;
}

/** A region of the canvas, px from its top-left corner. */
export interface Rect { left: number; top: number; right: number; bottom: number }

/**
 * Looking straight down with north up, where to put the camera so a box ``widthM`` by ``heightM`` fills the part of
 * the canvas a panel leaves uncovered (``band``), with a margin: its height, and how far east and north of the box's
 * middle it sits (metres on the ground, negative for west and south). The scale on the ground comes from the whole
 * view (Cesium's ``fov`` is horizontal on a wide view and vertical on a tall one); the offset moves the box's middle
 * from the canvas's middle to the band's.
 */
export function fitInBand(box: { widthM: number; heightM: number }, canvas: { width: number; height: number }, band: Rect,
  fov: number, margin = 1.15): { alt: number; eastM: number; northM: number } {
  const bandW = Math.max(1, band.right - band.left), bandH = Math.max(1, band.bottom - band.top);
  const metresPerPx = margin * Math.max(box.widthM / bandW, box.heightM / bandH);
  const aspect = canvas.width / Math.max(1, canvas.height);
  const fovy = aspect >= 1 ? 2 * Math.atan(Math.tan(fov / 2) / aspect) : fov;
  const alt = (metresPerPx * canvas.height) / 2 / Math.tan(fovy / 2);
  const eastM = (canvas.width / 2 - (band.left + band.right) / 2) * metresPerPx;
  const northM = ((band.top + band.bottom) / 2 - canvas.height / 2) * metresPerPx;
  return { alt, eastM, northM };
}
