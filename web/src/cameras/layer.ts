// Finland's road cameras on the globe (fusion phase 8, stage 2): one billboard per camera in its own ink, a small
// camera body with its lens (shape, not colour alone), on the ground. Fixed: nothing moves and nothing fades, so the
// clock does not touch them. Where each is on screen is worked out again only when the camera or canvas has changed.

import { Cartesian3, Ellipsoid, EllipsoidalOccluder, Matrix4, NearFarScalar } from "@cesium/core";
import { BillboardCollection, Credit, SceneTransforms, VerticalOrigin, type Billboard, type CesiumWidget } from "@cesium/engine";
import type { ScreenPoint } from "../globe/picking";
import { FAMILY_INK, INK } from "../globe/ink";
import type { LoadedCameras } from "./file";
import { cameraTitle } from "./words";

const MARK_PX = 14;
const SELECTED_SCALE = 1.6;
const MAX_NEAR = 10;
const DENSITY = 2;
const BY_DISTANCE = new NearFarScalar(1.5e5, 1.0, 4.0e6, 0.5);
/** CC BY 4.0 asks for the credit wherever the data is shown (its own words, not the ships', so each switch keeps its own). */
const CREDIT = new Credit(
  '<a href="https://www.digitraffic.fi/" target="_blank" rel="noopener noreferrer">Road cameras: Fintraffic / digitraffic.fi</a>, '
  + '<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC 4.0 BY</a>', true);

export interface CameraHit extends ScreenPoint {
  d: number;
}

export interface CamerasDrawn {
  shown: number;
  selected: string | null;
  points: CameraHit[];
}

export interface CamerasLayer {
  near: (x: number, y: number, radius: number) => CameraHit[];
  highlight: (id: string | null) => void;
  drawn: () => CamerasDrawn;
  stop: () => void;
}

function glyph(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = MARK_PX * DENSITY;
  const g = c.getContext("2d");
  if (!g) return c;
  g.scale(DENSITY, DENSITY);
  // A camera body with a raised viewfinder, and its lens as a ring.
  g.beginPath();
  g.roundRect(1.5, 4, MARK_PX - 3, MARK_PX - 6.5, 2);
  g.rect(4, 2.2, 3.5, 2);
  g.lineWidth = 2;
  g.lineJoin = "round";
  g.strokeStyle = INK.halo;
  g.stroke();
  g.fillStyle = FAMILY_INK.camera;
  g.fill();
  g.beginPath();
  g.arc(MARK_PX / 2, 7.8, 2.4, 0, 2 * Math.PI);
  g.fillStyle = INK.halo;
  g.fill();
  return c;
}

export function addCameras(viewer: CesiumWidget, { cameras }: LoadedCameras): CamerasLayer {
  const { scene, camera } = viewer;
  const collection = scene.primitives.add(new BillboardCollection({ scene })) as BillboardCollection;
  viewer.creditDisplay.addStaticCredit(CREDIT);
  const image = glyph();
  const boards = new Map<string, Billboard>();
  const where = cameras.map((c) => Cartesian3.fromDegrees(c.lon, c.lat, 0));
  cameras.forEach((c, i) => {
    const board = collection.add({
      id: `cam-${c.id}`, position: where[i], width: MARK_PX, height: MARK_PX, verticalOrigin: VerticalOrigin.CENTER,
      scaleByDistance: BY_DISTANCE,
    });
    board.setImage("cam-mark", image);
    boards.set(c.id, board);
  });
  scene.requestRender();
  let selected: string | null = null;
  let screen: { at: Matrix4; width: number; height: number; points: CameraHit[] } | null = null;

  const onScreen = (): CameraHit[] => {
    const width = scene.drawingBufferWidth;
    const height = scene.drawingBufferHeight;
    if (screen && screen.width === width && screen.height === height && Matrix4.equals(screen.at, camera.viewMatrix)) return screen.points;
    const occluder = new EllipsoidalOccluder(Ellipsoid.WGS84, camera.positionWC);
    const points: CameraHit[] = [];
    cameras.forEach((c, i) => {
      if (!occluder.isPointVisible(where[i])) return;
      const win = SceneTransforms.worldToWindowCoordinates(scene, where[i]);
      if (win) points.push({ id: `cam-${c.id}`, kind: "camera", label: cameraTitle(c), x: win.x, y: win.y, d: 0 });
    });
    screen = { at: Matrix4.clone(camera.viewMatrix), width, height, points };
    return points;
  };

  return {
    near(x, y, radius) {
      const hits: CameraHit[] = [];
      for (const p of onScreen()) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d <= radius) hits.push({ ...p, d });
      }
      return hits.sort((a, b) => a.d - b.d).slice(0, MAX_NEAR);
    },
    highlight(id) {
      if (selected) { const before = boards.get(selected); if (before) before.scale = 1; }
      selected = id;
      if (id) { const now = boards.get(id); if (now) now.scale = SELECTED_SCALE; }
      scene.requestRender();
    },
    drawn: () => ({ shown: cameras.length, selected, points: onScreen().map((p) => ({ ...p })) }),
    stop() {
      if (viewer.isDestroyed()) return;
      viewer.creditDisplay.removeStaticCredit(CREDIT);
      scene.primitives.remove(collection);
      scene.requestRender();
    },
  };
}
