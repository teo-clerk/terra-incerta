// The flood extents on the globe: a mark at each area drawn at the clock's time (a drop over a wave, so a shape and not
// a colour alone; named when selected), its filled extent when the camera is close (floodFill.ts), and the credit while
// any is drawn. A click inside a fill opens its area, where no mark is under the pointer.

import { Cartesian2, Cartesian3, Color, Ellipsoid, EllipsoidalOccluder, JulianDate, NearFarScalar } from "@cesium/core";
import { ConstantProperty, Credit, HorizontalOrigin, LabelStyle, SceneTransforms, VerticalOrigin, type CesiumWidget } from "@cesium/engine";
import { FAMILY_INK, FONT, INK } from "../globe/ink";
import type { ScreenPoint } from "../globe/picking";
import { groundAt } from "../globe/useGlobeScene";
import { floodShownAt, type Flood } from "./flood";
import { addFills } from "./floodFill";
import { inBox, insidePolygons } from "./reach";
import { areaTitle, CREDIT_WORDS } from "./words";

const PIN_PX = 18;
const DENSITY = 2;
/** The mark stands this far above its place, so that it never hides a flood of a few hectares. */
const LIFT_PX = 16;
const MARK_OFFSET = new Cartesian2(0, -LIFT_PX);
const LABEL_OFFSET = new Cartesian2(14, -LIFT_PX);
const MAX_NEAR = 10;
const MINUTE_MS = 60_000;
/** Copernicus EMS asks to be named wherever its maps are shown. */
const CREDIT = new Credit(
  `<a href="https://mapping.emergency.copernicus.eu/" target="_blank" rel="noopener noreferrer">Flood extents: ${CREDIT_WORDS}</a>`, true);

export interface FloodHit extends ScreenPoint {
  d: number;
  /** A filled area under the pointer, not a mark: it answers only where no mark does. */
  beneath?: boolean;
}

export interface FloodsDrawn {
  /** Areas drawn at the clock's time. */
  areas: number;
  /** Ids whose filled shape is built, is being built (never more than one), and is on screen. */
  built: string[];
  building: string[];
  filled: string[];
  selected: string | null;
}

export interface FloodLayer {
  near: (x: number, y: number, radius: number) => FloodHit[];
  highlight: (selected: string | null) => void;
  setVisible: (on: boolean) => void;
  drawn: () => FloodsDrawn;
  stop: () => void;
}

let dropGlyph: HTMLCanvasElement | null = null;
function glyph(): HTMLCanvasElement {
  if (dropGlyph) return dropGlyph;
  const c = document.createElement("canvas");
  c.width = c.height = PIN_PX * DENSITY;
  const g = c.getContext("2d");
  if (g) {
    const m = PIN_PX / 2;
    g.scale(DENSITY, DENSITY);
    g.lineCap = g.lineJoin = "round";
    g.beginPath();
    g.moveTo(m, 1.5); g.bezierCurveTo(m + 1, 4, m + 4, 5, m + 4, 7.5); g.arc(m, 7.5, 4, 0, Math.PI); g.bezierCurveTo(m - 4, 5, m - 1, 4, m, 1.5);
    g.lineWidth = 3; g.strokeStyle = INK.halo; g.stroke();
    g.fillStyle = FAMILY_INK.flood; g.fill();
    g.beginPath();
    g.moveTo(2, 15); g.quadraticCurveTo(5.5, 12, m, 15); g.quadraticCurveTo(12.5, 18, 16, 15);
    g.lineWidth = 4; g.strokeStyle = INK.halo; g.stroke();
    g.lineWidth = 2; g.strokeStyle = FAMILY_INK.flood; g.stroke();
  }
  dropGlyph = c;
  return c;
}

export function addFloods(viewer: CesiumWidget, floods: readonly Flood[], trueAtMs: number): FloodLayer {
  const { scene } = viewer;
  let visible = false;
  let selected: string | null = null;
  let credited = false;
  let minute = Number.NaN;
  const clockMs = () => JulianDate.toDate(viewer.clock.currentTime).getTime();
  const marks = floods.map((flood) => ({
    flood,
    at: Cartesian3.fromDegrees(flood.lon, flood.lat, 0),
    mark: viewer.entities.add({
      id: `flood-${flood.id}`,
      show: false,
      position: Cartesian3.fromDegrees(flood.lon, flood.lat, 0),
      billboard: { image: glyph(), width: PIN_PX, height: PIN_PX, verticalOrigin: VerticalOrigin.CENTER, pixelOffset: MARK_OFFSET },
      label: {
        show: false, text: areaTitle(flood), font: FONT.label, fillColor: Color.fromCssColorString(FAMILY_INK.flood),
        outlineColor: Color.fromCssColorString(INK.halo).withAlpha(0.85), outlineWidth: 3, style: LabelStyle.FILL_AND_OUTLINE,
        horizontalOrigin: HorizontalOrigin.LEFT, pixelOffset: LABEL_OFFSET, scaleByDistance: new NearFarScalar(1.5e6, 1.0, 4.0e7, 0.7),
      },
    }),
  }));
  const fills = addFills(viewer, floods);
  /** The areas drawn at the clock's time, worked out when the clock's minute, the reveal or the selection changes. */
  let shown: ReadonlySet<string> = new Set();
  const syncFills = () => fills.sync({ shown, selected, nowMs: Date.now() });

  const credit = (on: boolean) => {
    if (on === credited) return;
    credited = on;
    if (on) viewer.creditDisplay.addStaticCredit(CREDIT);
    else viewer.creditDisplay.removeStaticCredit(CREDIT);
  };
  /** Shows what the clock's time and the reveal allow; called when either changes (the clock at most once a minute). */
  const apply = () => {
    if (viewer.isDestroyed()) return;
    const at = clockMs();
    shown = new Set(visible ? floods.filter((f) => floodShownAt(f, trueAtMs, at)).map((f) => f.id) : []);
    for (const { flood, mark } of marks) mark.show = shown.has(flood.id);
    credit(marks.some(({ mark }) => mark.show));
    syncFills();
    scene.requestRender();
  };
  const stopTick = scene.preUpdate.addEventListener(() => {
    const m = Math.floor(clockMs() / MINUTE_MS);
    if (m === minute) return;
    minute = m;
    apply();
  });
  // A moved camera and a finished build are both seen after the frame that shows them.
  const stopFrames = scene.postRender.addEventListener(syncFills);

  const marksNear = (x: number, y: number, radius: number): FloodHit[] => {
    const occluder = new EllipsoidalOccluder(Ellipsoid.WGS84, viewer.camera.positionWC);
    const hits: FloodHit[] = [];
    for (const { flood, at, mark } of marks) {
      if (!mark.show) continue;
      const win = occluder.isPointVisible(at) ? SceneTransforms.worldToWindowCoordinates(scene, at) : undefined;
      const d = win ? Math.hypot(win.x - x, win.y - LIFT_PX - y) : Number.POSITIVE_INFINITY;
      if (win && d <= radius) hits.push({ id: `flood-${flood.id}`, kind: "flood", label: `Flood extent: ${areaTitle(flood)}`, x: win.x, y: win.y - LIFT_PX, d });
    }
    return hits.sort((a, b) => a.d - b.d).slice(0, MAX_NEAR);
  };

  return {
    near(x, y, radius) {
      const hits = marksNear(x, y, radius);
      const over = hits.length > 0 ? [] : fills.onScreen();
      const ground = over.length > 0 ? groundAt(viewer, new Cartesian2(x, y)) : null;
      if (!ground) return hits;
      return over.filter((f) => inBox(ground, f.bbox) && insidePolygons(ground.lon, ground.lat, f.polygons)).map((f): FloodHit =>
        ({ id: `flood-${f.id}`, kind: "flood", label: `Flood extent: ${areaTitle(f)}`, x, y, d: radius, beneath: true }));
    },
    highlight(id) {
      selected = id;
      if (viewer.isDestroyed()) return;
      for (const { flood, mark } of marks) if (mark.label) mark.label.show = new ConstantProperty(flood.id === id);
      apply();
    },
    setVisible(on) { visible = on; apply(); },
    drawn: () => ({ areas: marks.filter(({ mark }) => mark.show).length, ...fills.report(), selected }),
    stop() {
      stopTick();
      stopFrames();
      fills.stop();
      if (viewer.isDestroyed()) return;
      credit(false);
      for (const { mark } of marks) viewer.entities.remove(mark);
      scene.requestRender();
    },
  };
}
