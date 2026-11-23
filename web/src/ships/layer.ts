// Ships on the globe (fusion phase 7, stages 1 and 2): one billboard each in the ship ink, an arrow along its heading
// (shape, not colour alone) or a dot when it gives no direction, faded as its report ages; drawn at the clock's time
// from the reports seen this visit (marks.ts). One collection for every ship, so a poll or a clock step touches no
// entity. The selected ship is drawn larger, with a ring as wide as it could have gone since its newest report, in a
// pale wash of its own ink (the shared uncertainty rule, as a cyclone's cone is).

import { Cartesian3, Color, Ellipsoid, EllipsoidalOccluder, NearFarScalar } from "@cesium/core";
import {
  BillboardCollection, CallbackPositionProperty, CallbackProperty, ColorMaterialProperty, Credit, SceneTransforms, VerticalOrigin,
  type Billboard, type CesiumWidget, type Entity,
} from "@cesium/engine";
import type { ScreenPoint } from "../globe/picking";
import { FAMILY_INK, INK } from "../globe/ink";
import type { Fleet } from "./ais";
import { shipMarkAt, type ShipMark } from "./marks";

const MARK_PX = 14;
const SELECTED_SCALE = 1.5;
/** At most this many ships are offered under a pointer. */
const MAX_NEAR = 10;
const RING_FILL_ALPHA = 0.12;
const RING_EDGE_ALPHA = 0.75;
const DENSITY = 2;
/** Smaller far off, so a harbour seen from orbit is not one blot. */
const BY_DISTANCE = new NearFarScalar(2.0e5, 1.0, 6.0e6, 0.5);
const RAD = Math.PI / 180;
/** Fintraffic's terms ask for these words, a link to the licence, and a note of any change (in the Layers row): shown
 * on screen while ships are drawn. */
const CREDIT = new Credit(
  '<a href="https://www.digitraffic.fi/en/" target="_blank" rel="noopener noreferrer">Source: Fintraffic / digitraffic.fi</a>, license '
  + '<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC 4.0 BY</a>', true);
// Billboards copy what they are given, so one scratch of each serves every ship on every step.
const scratchPosition = new Cartesian3();
const scratchNorth = new Cartesian3();
const scratchColor = new Color();

export interface ShipsDrawn {
  shown: number;
  marks: (ShipMark & { mmsi: number })[];
  /** Where each drawn ship is on screen (those on the Earth's near side). */
  points: ShipHit[];
  /** The ship drawn larger, and its ring's radius (km) when one is drawn. */
  selected: number | null;
  ringKm: number | null;
}

export interface ShipHit extends ScreenPoint {
  d: number;
}

export interface ShipLayer {
  /** The ships drawn within ``radius`` px of a window point, nearest first. */
  near: (x: number, y: number, radius: number) => ShipHit[];
  /** Draws a ship larger, with its ring; null for none. */
  highlight: (mmsi: number | null) => void;
  /** A ship's mark as last drawn, or null when it is not drawn. */
  markOf: (mmsi: number) => ShipMark | null;
  setFleet: (fleet: Fleet) => void;
  /** The clock's time, and the time now on Digitraffic's clock (the hook's, refreshed while the clock is paused). */
  setTime: (atMs: number, nowMs: number) => void;
  /** What is drawn now: for the tests. */
  drawn: () => ShipsDrawn;
  stop: () => void;
}

function glyph(kind: "arrow" | "dot"): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = MARK_PX * DENSITY;
  const g = c.getContext("2d");
  if (!g) return c;
  const s = MARK_PX;
  g.scale(DENSITY, DENSITY);
  g.beginPath();
  if (kind === "arrow") {
    g.moveTo(s / 2, 1.5);
    g.lineTo(s - 3, s - 2);
    g.lineTo(s / 2, s - 5);
    g.lineTo(3, s - 2);
    g.closePath();
  } else {
    g.arc(s / 2, s / 2, 3.2, 0, 2 * Math.PI);
  }
  g.lineWidth = 2.5;
  g.strokeStyle = INK.halo;
  g.lineJoin = "round";
  g.stroke();
  g.fillStyle = FAMILY_INK.ship;
  g.fill();
  return c;
}

/** The unit vector pointing north along the ground at a place: a billboard's "up", so its rotation is a heading. */
function northAt(lat: number, lon: number, result: Cartesian3): Cartesian3 {
  const phi = lat * RAD;
  const lambda = lon * RAD;
  return Cartesian3.fromElements(-Math.sin(phi) * Math.cos(lambda), -Math.sin(phi) * Math.sin(lambda), Math.cos(phi), result);
}

export function addShips(viewer: CesiumWidget): ShipLayer {
  const collection = viewer.scene.primitives.add(new BillboardCollection({ scene: viewer.scene })) as BillboardCollection;
  viewer.creditDisplay.addStaticCredit(CREDIT);
  const arrow = glyph("arrow");
  const dot = glyph("dot");
  const boards = new Map<number, Billboard>();
  /** Which glyph each billboard shows, so a clock step sets an image only when it changes. */
  const pointing = new Map<number, boolean>();
  let fleet: Fleet = new Map();
  let atMs = Date.now();
  let nowMs = atMs;
  let marks: (ShipMark & { mmsi: number })[] = [];
  const byMmsi = new Map<number, ShipMark>();
  let selected: number | null = null;
  const ink = Color.fromCssColorString(FAMILY_INK.ship);
  const ringOf = () => (selected === null ? null : byMmsi.get(selected) ?? null);
  const reachM = () => Math.max(1, (ringOf()?.reachKm ?? 0) * 1000);
  const ring: Entity = viewer.entities.add({
    id: "ship-ring",
    position: new CallbackPositionProperty((_t, result) => {
      const m = ringOf();
      return m ? Cartesian3.fromDegrees(m.lon, m.lat, 0, undefined, result) : undefined;
    }, false),
    ellipse: {
      show: new CallbackProperty(() => (ringOf()?.reachKm ?? 0) > 0, false),
      semiMajorAxis: new CallbackProperty(reachM, false), semiMinorAxis: new CallbackProperty(reachM, false), height: 0,
      material: new ColorMaterialProperty(ink.withAlpha(RING_FILL_ALPHA)), outline: true, outlineColor: ink.withAlpha(RING_EDGE_ALPHA),
    },
  });

  const draw = () => {
    const next: (ShipMark & { mmsi: number })[] = [];
    byMmsi.clear();
    for (const [mmsi, board] of boards) {
      const ship = fleet.get(mmsi);
      const mark = ship ? shipMarkAt(ship, atMs, nowMs) : null;
      board.show = mark !== null;
      if (!mark) continue;
      board.position = Cartesian3.fromDegrees(mark.lon, mark.lat, 0, undefined, scratchPosition);
      const points = mark.directionDeg !== null;
      if (pointing.get(mmsi) !== points) {
        board.setImage(points ? "ship-arrow" : "ship-dot", points ? arrow : dot);
        pointing.set(mmsi, points);
      }
      board.alignedAxis = mark.directionDeg === null ? Cartesian3.ZERO : northAt(mark.lat, mark.lon, scratchNorth);
      board.rotation = mark.directionDeg === null ? 0 : -mark.directionDeg * RAD;
      board.color = Color.fromAlpha(Color.WHITE, mark.alpha, scratchColor);
      board.scale = mmsi === selected ? SELECTED_SCALE : 1;
      next.push({ mmsi, ...mark });
      byMmsi.set(mmsi, mark);
    }
    marks = next;
    viewer.scene.requestRender();
  };

  /** The drawn ships within ``radius`` px of a window point, nearest first. */
  const within = (x: number, y: number, radius: number): ShipHit[] => {
    const { scene, camera } = viewer;
    const occluder = new EllipsoidalOccluder(Ellipsoid.WGS84, camera.positionWC);
    const hits: ShipHit[] = [];
    for (const [mmsi, m] of byMmsi) {
      const at = Cartesian3.fromDegrees(m.lon, m.lat, 0, undefined, scratchPosition);
      const win = occluder.isPointVisible(at) ? SceneTransforms.worldToWindowCoordinates(scene, at) : undefined;
      const d = win ? Math.hypot(win.x - x, win.y - y) : Number.POSITIVE_INFINITY;
      if (win && d <= radius) hits.push({ id: `ship-${mmsi}`, kind: "ship", label: `Ship ${mmsi}`, x: win.x, y: win.y, d });
    }
    return hits.sort((a, b) => a.d - b.d);
  };

  return {
    near: (x, y, radius) => within(x, y, radius).slice(0, MAX_NEAR),
    highlight: (mmsi) => { selected = mmsi; draw(); },
    markOf: (mmsi) => byMmsi.get(mmsi) ?? null,
    setFleet: (f) => {
      fleet = f;
      for (const [mmsi, board] of boards) {
        if (!f.has(mmsi)) { collection.remove(board); boards.delete(mmsi); pointing.delete(mmsi); }
      }
      for (const mmsi of f.keys()) {
        if (!boards.has(mmsi)) {
          boards.set(mmsi, collection.add({ position: Cartesian3.ZERO, width: MARK_PX, height: MARK_PX, verticalOrigin: VerticalOrigin.CENTER, scaleByDistance: BY_DISTANCE, show: false }));
        }
      }
      draw();
    },
    setTime: (at, now) => { atMs = at; nowMs = now; draw(); },
    drawn: () => {
      const ring = ringOf()?.reachKm ?? null;
      return { shown: marks.length, marks, points: within(0, 0, Number.POSITIVE_INFINITY), selected, ringKm: ring !== null && ring > 0 ? ring : null };
    },
    stop: () => {
      if (viewer.isDestroyed()) return;
      viewer.creditDisplay.removeStaticCredit(CREDIT);
      viewer.entities.remove(ring);
      viewer.scene.primitives.remove(collection);
      viewer.scene.requestRender();
    },
  };
}
