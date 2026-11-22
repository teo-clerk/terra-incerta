// Points on the Earth's surface to the wind's canvas (fusion phase 5, stage 3): one view-projection matrix a frame,
// from Cesium's public camera, and a horizon test against the ellipsoid, with no Cesium call per point.

/** WGS84, as Cesium's Ellipsoid.WGS84. */
export const WGS84_A = 6_378_137;
export const WGS84_B = 6_356_752.314245179;
const E2 = 1 - (WGS84_B * WGS84_B) / (WGS84_A * WGS84_A);
const RAD = Math.PI / 180;

/** A point on the ellipsoid (height 0) in Earth-fixed metres, into ``out`` at ``at``. */
export function toEcef(lon: number, lat: number, out: Float64Array, at = 0): void {
  const phi = lat * RAD, lambda = lon * RAD;
  const s = Math.sin(phi), c = Math.cos(phi);
  const n = WGS84_A / Math.sqrt(1 - E2 * s * s);
  out[at] = n * c * Math.cos(lambda);
  out[at + 1] = n * c * Math.sin(lambda);
  out[at + 2] = n * (1 - E2) * s;
}

export interface ScreenView {
  /** Projection times view, column-major (Cesium's Matrix4 order). */
  m: Float64Array;
  /** The camera, scaled to the unit sphere (for the horizon test). */
  cx: number; cy: number; cz: number;
  width: number;
  height: number;
}

export function screenView(viewProjection: ArrayLike<number>, camera: { x: number; y: number; z: number }, width: number, height: number): ScreenView {
  return {
    m: Float64Array.from(viewProjection), width, height,
    cx: camera.x / (WGS84_A * WGS84_A), cy: camera.y / (WGS84_A * WGS84_A), cz: camera.z / (WGS84_B * WGS84_B),
  };
}

/** A surface point's place on the canvas (pixels from the top left), into ``out`` at ``at``; false if it is beyond the
 * horizon, behind the camera or off the canvas. */
export function project(view: ScreenView, x: number, y: number, z: number, out: Float64Array, at = 0): boolean {
  // On the ellipsoid, a point is in sight when the camera is above its tangent plane.
  if (x * view.cx + y * view.cy + z * view.cz <= 1) return false;
  const m = view.m;
  const w = m[3] * x + m[7] * y + m[11] * z + m[15];
  if (w <= 0) return false;
  const sx = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) * 0.5 * view.width;
  const sy = (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5 * view.height;
  if (sx < 0 || sy < 0 || sx > view.width || sy > view.height) return false;
  out[at] = sx;
  out[at + 1] = sy;
  return true;
}
