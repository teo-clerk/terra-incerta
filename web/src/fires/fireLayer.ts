// Idea from God's Eye View: src/layers/firms/
// FIRMS's fires on the globe (fusion phase 4, stage 3): one point per fire in a static PointPrimitiveCollection, sized
// by its summed strength, drawn while the clock is between its first detection and a day after its last and the event
// marks are revealed. Fires do not move, so nothing is rewritten each frame: shows are reset once a clock minute.
// The click test cuts a cone around the pointer's ray before it projects anything (as the catalogue's does).

import { Cartesian2, Cartesian3, Color, Ellipsoid, EllipsoidalOccluder, JulianDate, Ray } from "@cesium/core";
import { PerspectiveFrustum, PointPrimitiveCollection, SceneTransforms, type CesiumWidget, type PointPrimitive } from "@cesium/engine";
import type { ScreenPoint } from "../globe/picking";
import { FAMILY_INK, INK } from "../globe/ink";
import { fireShownAt, pointPx, type Fire } from "./fire";

const SELECTED_EXTRA_PX = 4;
const MAX_NEAR = 10;
const MINUTE_MS = 60_000;
/** The cone around the pointer's ray is this much wider than the pick radius, so nothing at its edge is missed. */
const CONE_SLACK = 1.5;

export interface FireHit extends ScreenPoint {
  d: number;
}

export interface FireLayer {
  near: (x: number, y: number, radius: number) => FireHit[];
  highlight: (selected: string | null) => void;
  setVisible: (on: boolean) => void;
  /** Fires drawn now: for the tests and the frame gate. */
  shown: () => number;
  stop: () => void;
}

const fill = Color.fromCssColorString(FAMILY_INK.detection);
const outline = Color.fromCssColorString(INK.halo).withAlpha(0.7);
const selectedOutline = Color.WHITE;

/** ``minDetections``: fires seen fewer times are not drawn (the frame gate's fall-back; 1 draws every fire). */
export function addFires(viewer: CesiumWidget, fires: readonly Fire[], minDetections = 1): FireLayer {
  const { scene } = viewer;
  const collection = scene.primitives.add(new PointPrimitiveCollection()) as PointPrimitiveCollection;
  collection.show = false;
  const drawable = fires.filter((f) => f.detections >= minDetections);
  const points: PointPrimitive[] = drawable.map((f) => collection.add({
    position: Cartesian3.fromDegrees(f.lon, f.lat, 0),
    pixelSize: pointPx(f.frpSum), color: fill, outlineColor: outline, outlineWidth: 1, show: false,
  }));
  const index = new Map(drawable.map((f, i) => [f.id, i]));
  let selected = -1;
  let minute = Number.NaN;
  const clockMs = () => JulianDate.toDate(viewer.clock.currentTime).getTime();

  const apply = () => {
    const ms = clockMs();
    for (let i = 0; i < points.length; i++) {
      const show = fireShownAt(drawable[i], ms);
      if (points[i].show !== show) points[i].show = show;
    }
    scene.requestRender();
  };
  const stopTick = scene.preUpdate.addEventListener(() => {
    const m = Math.floor(clockMs() / MINUTE_MS);
    if (m === minute) return;
    minute = m;
    apply();
  });

  const ray = new Ray();
  const toPoint = new Cartesian3();
  const win = new Cartesian2();
  return {
    near: (x, y, radius) => {
      if (!collection.show) return [];
      const camera = viewer.camera;
      if (!camera.getPickRay(new Cartesian2(x, y), ray)) return [];
      const fovy = camera.frustum instanceof PerspectiveFrustum && camera.frustum.fovy !== undefined ? camera.frustum.fovy : Math.PI / 3;
      const pixel = (2 * Math.tan(fovy / 2)) / Math.max(1, scene.canvas.clientHeight);
      const cosLimit = Math.cos(Math.min(Math.PI / 2, Math.atan(radius * pixel * CONE_SLACK)));
      const occluder = new EllipsoidalOccluder(Ellipsoid.WGS84, camera.positionWC);
      const hits: FireHit[] = [];
      for (let i = 0; i < points.length; i++) {
        if (!points[i].show) continue;
        const p = points[i].position;
        Cartesian3.subtract(p, ray.origin, toPoint);
        if (Cartesian3.dot(toPoint, ray.direction) < cosLimit * Cartesian3.magnitude(toPoint)) continue;
        const w = occluder.isPointVisible(p) ? SceneTransforms.worldToWindowCoordinates(scene, p, win) : undefined;
        const d = w ? Math.hypot(w.x - x, w.y - y) : Number.POSITIVE_INFINITY;
        if (w && d <= radius) hits.push({ id: `fire-${drawable[i].id}`, kind: "fire", label: `Fire, ${drawable[i].detections} detections`, x: w.x, y: w.y, d });
      }
      return hits.sort((a, b) => a.d - b.d).slice(0, MAX_NEAR);
    },
    highlight: (id) => {
      const i = id === null ? -1 : index.get(id) ?? -1;
      if (i === selected) return;
      if (selected >= 0) { points[selected].pixelSize = pointPx(drawable[selected].frpSum); points[selected].outlineColor = outline; points[selected].outlineWidth = 1; }
      selected = i;
      if (i >= 0) { points[i].pixelSize = pointPx(drawable[i].frpSum) + SELECTED_EXTRA_PX; points[i].outlineColor = selectedOutline; points[i].outlineWidth = 2; }
      scene.requestRender();
    },
    setVisible: (on) => { collection.show = on; scene.requestRender(); },
    shown: () => (collection.show ? points.filter((p) => p.show).length : 0),
    stop: () => {
      stopTick();
      if (viewer.isDestroyed()) return;
      scene.primitives.remove(collection);
      scene.requestRender();
    },
  };
}
