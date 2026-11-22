// Where a direction falls on the six faces of Cesium's sky box, and back. The box samples its cube map with the
// direction itself (TEME axes: +X to the equinox, +Z to the north pole), in WebGL's cube-map layout; Cesium uploads
// each face with its rows flipped (CubeMap's default flipY), so a canvas row y is texture row size − y.

import type { Vec3 } from "./stars";

export const FACES = ["positiveX", "negativeX", "positiveY", "negativeY", "positiveZ", "negativeZ"] as const;
export type Face = (typeof FACES)[number];

/** The face and the continuous canvas position (0–size) a direction lands on. */
export function facePixel(d: Vec3, size: number): { face: Face; x: number; y: number } {
  const [x, y, z] = d;
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  let face: Face, sc: number, tc: number, ma: number;
  if (ax >= ay && ax >= az) {
    ma = ax;
    [face, sc, tc] = x > 0 ? ["positiveX", -z, -y] : ["negativeX", z, -y];
  } else if (ay >= az) {
    ma = ay;
    [face, sc, tc] = y > 0 ? ["positiveY", x, z] : ["negativeY", x, -z];
  } else {
    ma = az;
    [face, sc, tc] = z > 0 ? ["positiveZ", x, -y] : ["negativeZ", -x, -y];
  }
  const s = 0.5 * (sc / ma + 1), t = 0.5 * (tc / ma + 1);
  return { face, x: s * size, y: (1 - t) * size };
}

/** Where a direction lands on the plane of a chosen face, in that face's canvas positions (past the edges when the
 * direction belongs to a neighbouring face); null when it points away from the face. A star near an edge is drawn on
 * both faces this way, so its dot is not cut in half. */
export function onFace(d: Vec3, face: Face, size: number): { x: number; y: number } | null {
  const [x, y, z] = d;
  const [ma, sc, tc] = {
    positiveX: [x, -z, -y], negativeX: [-x, z, -y],
    positiveY: [y, x, z], negativeY: [-y, x, -z],
    positiveZ: [z, x, -y], negativeZ: [-z, -x, -y],
  }[face];
  if (ma <= 0) return null;
  return { x: 0.5 * (sc / ma + 1) * size, y: (1 - 0.5 * (tc / ma + 1)) * size };
}

/** The unit direction through a canvas position of a face (the inverse of facePixel). */
export function faceDirection(face: Face, px: number, py: number, size: number): Vec3 {
  const sc = (2 * px) / size - 1, tc = 2 * (1 - py / size) - 1;
  const byFace: Record<Face, Vec3> = {
    positiveX: [1, -tc, -sc], negativeX: [-1, -tc, sc],
    positiveY: [sc, 1, tc], negativeY: [sc, -1, -tc],
    positiveZ: [sc, -tc, 1], negativeZ: [-sc, -tc, -1],
  };
  const v = byFace[face];
  const n = Math.hypot(...v);
  return [v[0] / n, v[1] / n, v[2] / n];
}
