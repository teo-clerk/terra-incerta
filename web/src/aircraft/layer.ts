// The still picture of air traffic on the globe (fusion phase 7, stage 4): one billboard per aircraft in its own ink,
// an aircraft's outline turned to its track (shape, not colour alone), or a dot when it gives none, all faded together
// as the picture ages. Still: each is where the scan heard it, never moved on. One collection for all, so a clock step
// touches only their colour. Where each is on screen is worked out again only when the camera has moved.

import { Cartesian3, Color, Ellipsoid, EllipsoidalOccluder, Matrix4, NearFarScalar } from "@cesium/core";
import { BillboardCollection, Credit, SceneTransforms, VerticalOrigin, type Billboard, type CesiumWidget } from "@cesium/engine";
import type { ScreenPoint } from "../globe/picking";
import { FAMILY_INK, INK } from "../globe/ink";
import { aircraftAt, type LoadedAircraft, type Plane } from "./file";
import { planeTitle } from "./words";

const MARK_PX = 14;
const SELECTED_SCALE = 1.6;
const MAX_NEAR = 10;
const DENSITY = 2;
const BY_DISTANCE = new NearFarScalar(2.0e5, 1.0, 6.0e6, 0.45);
const RAD = Math.PI / 180;
/** ODbL asks for the credit wherever the data is shown. */
const CREDIT = new Credit(
  '<a href="https://www.adsb.lol/" target="_blank" rel="noopener noreferrer">Aircraft: adsb.lol contributors</a>, '
  + '<a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener noreferrer">ODbL 1.0</a>', true);
const scratchNorth = new Cartesian3();
const scratchColor = new Color();

export interface AircraftHit extends ScreenPoint {
  d: number;
}

export interface AircraftDrawn {
  shown: number;
  alpha: number;
  selected: string | null;
  points: AircraftHit[];
}

export interface AircraftLayer {
  near: (x: number, y: number, radius: number) => AircraftHit[];
  highlight: (id: string | null) => void;
  setTime: (atMs: number, nowMs: number) => void;
  drawn: () => AircraftDrawn;
  stop: () => void;
}

function glyph(kind: "plane" | "dot"): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = MARK_PX * DENSITY;
  const g = c.getContext("2d");
  if (!g) return c;
  const s = MARK_PX;
  g.scale(DENSITY, DENSITY);
  g.beginPath();
  if (kind === "plane") {
    // Nose up: fuselage, swept wings, tailplane.
    const m = s / 2;
    g.moveTo(m, 0.8);
    g.lineTo(m + 1.2, 4.6);
    g.lineTo(s - 1, 8);
    g.lineTo(s - 1, 9.3);
    g.lineTo(m + 1.2, 7.8);
    g.lineTo(m + 0.9, 11);
    g.lineTo(m + 2.6, 12.4);
    g.lineTo(m + 2.6, 13.3);
    g.lineTo(m, 12.6);
    g.lineTo(m - 2.6, 13.3);
    g.lineTo(m - 2.6, 12.4);
    g.lineTo(m - 0.9, 11);
    g.lineTo(m - 1.2, 7.8);
    g.lineTo(1, 9.3);
    g.lineTo(1, 8);
    g.lineTo(m - 1.2, 4.6);
    g.closePath();
  } else {
    g.arc(s / 2, s / 2, 3, 0, 2 * Math.PI);
  }
  g.lineWidth = 2;
  g.strokeStyle = INK.halo;
  g.lineJoin = "round";
  g.stroke();
  g.fillStyle = FAMILY_INK.aircraft;
  g.fill();
  return c;
}

function northAt(lat: number, lon: number, result: Cartesian3): Cartesian3 {
  const phi = lat * RAD;
  const lambda = lon * RAD;
  return Cartesian3.fromElements(-Math.sin(phi) * Math.cos(lambda), -Math.sin(phi) * Math.sin(lambda), Math.cos(phi), result);
}

export function addAircraft(viewer: CesiumWidget, { planes, scanMs }: LoadedAircraft): AircraftLayer {
  const { scene, camera } = viewer;
  const collection = scene.primitives.add(new BillboardCollection({ scene })) as BillboardCollection;
  viewer.creditDisplay.addStaticCredit(CREDIT);
  const plane = glyph("plane");
  const dot = glyph("dot");
  const boards = new Map<string, Billboard>();
  const where = planes.map((p) => Cartesian3.fromDegrees(p.lon, p.lat, 0));
  planes.forEach((p, i) => {
    const board = collection.add({
      id: `air-${p.id}`, position: where[i], width: MARK_PX, height: MARK_PX, verticalOrigin: VerticalOrigin.CENTER,
      scaleByDistance: BY_DISTANCE, show: false,
      alignedAxis: p.track === null ? Cartesian3.ZERO : northAt(p.lat, p.lon, scratchNorth),
      rotation: p.track === null ? 0 : -p.track * RAD,
    });
    board.setImage(p.track === null ? "air-dot" : "air-plane", p.track === null ? dot : plane);
    boards.set(p.id, board);
  });
  let alpha = 0;
  let selected: string | null = null;
  /** Each aircraft's place on screen, worked out again only when the camera has moved or the canvas has changed. */
  let screen: { at: Matrix4; width: number; height: number; points: AircraftHit[] } | null = null;

  const paint = () => {
    for (const [id, board] of boards) {
      board.show = alpha > 0;
      board.color = Color.fromAlpha(Color.WHITE, alpha, scratchColor);
      board.scale = id === selected ? SELECTED_SCALE : 1;
    }
    scene.requestRender();
  };

  const onScreen = (): AircraftHit[] => {
    if (alpha === 0) return [];
    const width = scene.drawingBufferWidth;
    const height = scene.drawingBufferHeight;
    if (screen && screen.width === width && screen.height === height && Matrix4.equals(screen.at, camera.viewMatrix)) return screen.points;
    const occluder = new EllipsoidalOccluder(Ellipsoid.WGS84, camera.positionWC);
    const points: AircraftHit[] = [];
    planes.forEach((p: Plane, i) => {
      if (!occluder.isPointVisible(where[i])) return;
      const win = SceneTransforms.worldToWindowCoordinates(scene, where[i]);
      if (win) points.push({ id: `air-${p.id}`, kind: "aircraft", label: planeTitle(p), x: win.x, y: win.y, d: 0 });
    });
    screen = { at: Matrix4.clone(camera.viewMatrix), width, height, points };
    return points;
  };

  return {
    near(x, y, radius) {
      const hits: AircraftHit[] = [];
      for (const p of onScreen()) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d <= radius) hits.push({ ...p, d });
      }
      return hits.sort((a, b) => a.d - b.d).slice(0, MAX_NEAR);
    },
    highlight(id) { selected = id; paint(); },
    setTime(atMs, nowMs) {
      const at = aircraftAt(scanMs, atMs, nowMs);
      const next = at.draw ? Math.round(at.alpha * 20) / 20 : 0;
      if (next === alpha) return;
      alpha = next;
      screen = null;
      paint();
    },
    drawn: () => ({ shown: alpha > 0 ? planes.length : 0, alpha, selected, points: onScreen().map((p) => ({ ...p })) }),
    stop() {
      if (viewer.isDestroyed()) return;
      viewer.creditDisplay.removeStaticCredit(CREDIT);
      scene.primitives.remove(collection);
      scene.requestRender();
    },
  };
}
