// The globe camera as a story's pose (stories/camera.ts): read in degrees and metres, and set in one step. Setting
// the view fires no pointer events, so the player can tell its own camera moves from the visitor's drag.

import { Cartesian3, Math as CesiumMath } from "@cesium/core";
import type { CesiumWidget } from "@cesium/engine";
import type { Pose } from "./camera";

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
