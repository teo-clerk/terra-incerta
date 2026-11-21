// Framing a point in the part of the globe the visitor can see. On a phone the card's sheet covers the lower half of
// the canvas and the search and tabs cover its top, so a point framed in the canvas's middle would sit under the
// sheet. This is the plain geometry (tested in framing.test.ts); flight.ts points the camera with it.

export const EARTH_RADIUS_M = 6_371_000;

export type Vec3 = readonly [number, number, number];

const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** How far (px) the middle of the uncovered band, from ``top`` to ``bottom`` px, sits above the middle of a canvas
 * this tall; nothing when no band is left. */
export function bandLift(canvasHeight: number, top: number, bottom: number): number {
  if (!(bottom > top)) return 0;
  return canvasHeight / 2 - (top + bottom) / 2;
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
 * the camera's direction and up, turned down by ``lift`` radians so the point shows that much above the middle.
 */
export function obliqueView(heading: number, pitch: number, range: number, lift: number): { offset: Vec3; direction: Vec3; up: Vec3 } {
  const [sh, ch, sp, cp] = [Math.sin(heading), Math.cos(heading), Math.sin(pitch), Math.cos(pitch)];
  const look: Vec3 = [sh * cp, ch * cp, sp];
  const up: Vec3 = [-sh * sp, -ch * sp, cp];
  const [sl, cl] = [Math.sin(lift), Math.cos(lift)];
  return {
    offset: scale(look, -range),
    direction: add(scale(look, cl), scale(up, -sl)),
    up: add(scale(up, cl), scale(look, sl)),
  };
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

/** The camera height, looking straight down, at which a strip ``widthM`` wide fills the view's width (with a
 * margin). Cesium's ``fov`` is horizontal on a wide view and vertical on a tall one, where the width sees less. */
export function heightToFit(widthM: number, fov: number, aspect: number, margin = 1.15): number {
  const across = aspect >= 1 ? fov : 2 * Math.atan(Math.tan(fov / 2) * aspect);
  return (widthM / 2 / Math.tan(across / 2)) * margin;
}
