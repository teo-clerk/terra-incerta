// Cesium 1.146's zoom towards the cursor (ScreenSpaceCameraController's handleZoom) turns the camera about the cross
// product of the ground under the cursor and the ground under the screen's centre. With the cursor on the exact
// centre pixel the two picks can be the same point: the axis is the zero vector, rounding leaves their dot product
// just below 1 so Cesium goes ahead, its normalize throws, and the globe stops drawing for good. The full-height
// canvas has even sizes, so a cursor can sit exactly on the centre. A turn about no axis is no turn: it is skipped.

type Axis = { x: number; y: number; z: number };

interface Turns {
  rotate(axis: Axis, angle?: number): void;
}

/** Wraps this camera's ``rotate`` (Cesium's own controls call it too) so a zero or broken axis does nothing. */
export function skipTurnsAboutNoAxis(camera: Turns): void {
  const rotate = camera.rotate.bind(camera);
  camera.rotate = (axis, angle) => {
    const squared = axis.x * axis.x + axis.y * axis.y + axis.z * axis.z;
    if (!(squared > 0) || !Number.isFinite(squared)) return;
    rotate(axis, angle);
  };
}
