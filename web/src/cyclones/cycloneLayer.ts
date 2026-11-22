// Idea from God's Eye View: src/layers/cyclones/
// Tropical cyclones on the globe (fusion phase 4, stages 4 and 5): each one's track as it was known at the clock's
// time, its forecast (dashed) and its cone (a pale wash of the cyclone ink, fading as the forecast ages: the shared
// uncertainty rule) once the forecast had been issued. A cyclone that matches an EONET storm is drawn from that storm's
// mark; one that matches none gets a two-armed spiral of its own, which a click opens. Redrawn once a clock minute.

import { Cartesian2, Cartesian3, Color, Ellipsoid, EllipsoidalOccluder, JulianDate, NearFarScalar } from "@cesium/core";
import {
  ColorMaterialProperty, ConstantPositionProperty, ConstantProperty, HorizontalOrigin, LabelStyle, PolygonHierarchy,
  PolylineDashMaterialProperty, SceneTransforms, VerticalOrigin, type CesiumWidget, type Entity,
} from "@cesium/engine";
import type { ScreenPoint } from "../globe/picking";
import { FAMILY_INK, FONT, INK } from "../globe/ink";
import { coneAlpha, cycloneShownAt, displayName, forecastShownAt, positionAt, trackUpTo, type Cyclone } from "./cyclone";

const PIN_PX = 18;
const DENSITY = 2;
const LINE_PX = 2;
const SELECTED_LINE_PX = 3.5;
const CONE_ALPHA = 0.22;
const DASH_PX = 12;
const LABEL_OFFSET = new Cartesian2(14, 0);
const MAX_NEAR = 10;
const MINUTE_MS = 60_000;

export interface CycloneHit extends ScreenPoint {
  d: number;
}

export interface CycloneLayer {
  near: (x: number, y: number, radius: number) => CycloneHit[];
  highlight: (selected: string | null) => void;
  /** The cyclones an EONET storm's mark already stands for, each with the moment that mark first appears (the storm's
   * first report): from then their own marks hide (no rebuild); before it, as a story steps along the track, the
   * cyclone's own mark is the only one there is. */
  setMatched: (matched: ReadonlyMap<string, number>) => void;
  setVisible: (on: boolean) => void;
  /** What is drawn now: for the tests. */
  drawn: () => { marks: number; tracks: number; forecasts: number; cones: number };
  stop: () => void;
}

let spiral: HTMLCanvasElement | null = null;
function glyph(): HTMLCanvasElement {
  if (spiral) return spiral;
  const c = document.createElement("canvas");
  c.width = c.height = PIN_PX * DENSITY;
  const g = c.getContext("2d");
  if (g) {
    const m = PIN_PX / 2;
    g.scale(DENSITY, DENSITY);
    const arms = () => {
      g.beginPath(); g.arc(m, m, 3, 0, 2 * Math.PI);
      g.moveTo(m + 3, m); g.quadraticCurveTo(m + 7, m - 6, m - 1, m - 7.5);
      g.moveTo(m - 3, m); g.quadraticCurveTo(m - 7, m + 6, m + 1, m + 7.5);
    };
    arms(); g.lineWidth = 4.5; g.strokeStyle = INK.halo; g.stroke();
    arms(); g.lineWidth = 2; g.strokeStyle = FAMILY_INK.cyclone; g.stroke();
  }
  spiral = c;
  return c;
}

const ink = Color.fromCssColorString(FAMILY_INK.cyclone);
const halo = Color.fromCssColorString(INK.halo).withAlpha(0.85);
const degrees = (pts: readonly { lon: number; lat: number }[]) => Cartesian3.fromDegreesArray(pts.flatMap((p) => [p.lon, p.lat]));

function hierarchy(rings: number[][][]) {
  const [outer, ...holes] = rings;
  return new PolygonHierarchy(Cartesian3.fromDegreesArray(outer.flat()), holes.map((h) => new PolygonHierarchy(Cartesian3.fromDegreesArray(h.flat()))));
}

type Drawn = { c: Cyclone; mark: Entity; track: Entity; forecast: Entity | null; cones: Entity[]; trackKey: string };

export function addCyclones(viewer: CesiumWidget, cyclones: readonly Cyclone[], trueAtMs: Readonly<Record<string, number>>): CycloneLayer {
  let visible = false;
  let matched: ReadonlyMap<string, number> = new Map();
  let selected: string | null = null;
  let minute = Number.NaN;
  const clockMs = () => JulianDate.toDate(viewer.clock.currentTime).getTime();
  const drawn: Drawn[] = cyclones.map((c) => {
    const mark = viewer.entities.add({
      id: `cyclone-${c.id}`, show: false, position: Cartesian3.fromDegrees(c.lon, c.lat, 0),
      billboard: { image: glyph(), width: PIN_PX, height: PIN_PX, verticalOrigin: VerticalOrigin.CENTER },
      label: {
        show: false, text: displayName(c), font: FONT.label, fillColor: ink, outlineColor: halo, outlineWidth: 3, style: LabelStyle.FILL_AND_OUTLINE,
        horizontalOrigin: HorizontalOrigin.LEFT, pixelOffset: LABEL_OFFSET, scaleByDistance: new NearFarScalar(1.5e6, 1.0, 4.0e7, 0.7),
      },
    });
    // "/" is not allowed in a record's id, so no derived id can equal another record's own (cyclone-<id>).
    const track = viewer.entities.add({ id: `cyclone/track/${c.id}`, show: false, polyline: { positions: [], width: LINE_PX, material: ink } });
    const ahead = c.track.length ? [c.track[c.track.length - 1], ...c.forecast] : c.forecast;
    const forecast = ahead.length < 2 ? null : viewer.entities.add({
      id: `cyclone/forecast/${c.id}`, show: false,
      polyline: { positions: degrees(ahead), width: LINE_PX, material: new PolylineDashMaterialProperty({ color: ink, dashLength: DASH_PX }) },
    });
    const cones = (c.cone ?? []).map((rings, i) => viewer.entities.add({
      id: `cyclone/cone/${c.id}/${i}`, show: false,
      polygon: { hierarchy: hierarchy(rings), material: new ColorMaterialProperty(ink.withAlpha(CONE_ALPHA)) },
    }));
    return { c, mark, track, forecast, cones, trackKey: "" };
  });

  const apply = () => {
    if (viewer.isDestroyed()) return;
    const ms = clockMs();
    for (const d of drawn) {
      const shown = visible && cycloneShownAt(d.c, ms, trueAtMs[d.c.source] ?? ms);
      const past = shown ? trackUpTo(d.c, ms) : [];
      const key = past.map((p) => `${p.lon.toFixed(3)},${p.lat.toFixed(3)}`).join(";");
      if (key !== d.trackKey) {
        d.trackKey = key;
        if (d.track.polyline) d.track.polyline.positions = new ConstantProperty(past.length >= 2 ? degrees(past) : []);
      }
      d.track.show = past.length >= 2;
      const ahead = shown && forecastShownAt(d.c, ms);
      if (d.forecast) d.forecast.show = ahead;
      const alpha = ahead ? coneAlpha(d.c, ms) : 0;
      for (const cone of d.cones) {
        cone.show = alpha > 0;
        if (cone.polygon && alpha > 0) cone.polygon.material = new ColorMaterialProperty(ink.withAlpha(CONE_ALPHA * alpha));
      }
      const standsFrom = matched.get(d.c.id);
      d.mark.show = shown && !(standsFrom !== undefined && ms >= standsFrom);
      const p = positionAt(d.c, ms);
      d.mark.position = new ConstantPositionProperty(Cartesian3.fromDegrees(p.lon, p.lat, 0));
    }
    viewer.scene.requestRender();
  };
  const stopTick = viewer.scene.preUpdate.addEventListener(() => {
    const m = Math.floor(clockMs() / MINUTE_MS);
    if (m === minute) return;
    minute = m;
    apply();
  });
  const select = (id: string | null) => {
    if (viewer.isDestroyed() || id === selected) return;
    for (const d of drawn) {
      if (d.c.id !== id && d.c.id !== selected) continue;
      const on = d.c.id === id;
      const width = new ConstantProperty(on ? SELECTED_LINE_PX : LINE_PX);
      if (d.track.polyline) d.track.polyline.width = width;
      if (d.forecast?.polyline) d.forecast.polyline.width = width;
      if (d.mark.label) d.mark.label.show = new ConstantProperty(on);
    }
    selected = id;
    viewer.scene.requestRender();
  };

  return {
    near: (x, y, radius) => {
      const { scene, camera } = viewer;
      const occluder = new EllipsoidalOccluder(Ellipsoid.WGS84, camera.positionWC);
      const now = JulianDate.now();
      const hits: CycloneHit[] = [];
      for (const { c, mark } of drawn) {
        if (!mark.show) continue;
        const at = mark.position?.getValue(now);
        const win = at && occluder.isPointVisible(at) ? SceneTransforms.worldToWindowCoordinates(scene, at) : undefined;
        const d = win ? Math.hypot(win.x - x, win.y - y) : Number.POSITIVE_INFINITY;
        if (win && d <= radius) hits.push({ id: `cyclone-${c.id}`, kind: "cyclone", label: displayName(c), x: win.x, y: win.y, d });
      }
      return hits.sort((a, b) => a.d - b.d).slice(0, MAX_NEAR);
    },
    highlight: select,
    setVisible: (on) => { visible = on; apply(); },
    setMatched: (set) => { matched = set; apply(); },
    drawn: () => ({
      marks: drawn.filter((d) => d.mark.show).length, tracks: drawn.filter((d) => d.track.show).length,
      forecasts: drawn.filter((d) => d.forecast?.show).length, cones: drawn.reduce((n, d) => n + d.cones.filter((k) => k.show).length, 0),
    }),
    stop: () => {
      stopTick();
      if (viewer.isDestroyed()) return;
      for (const d of drawn) for (const e of [d.mark, d.track, d.forecast, ...d.cones]) if (e) viewer.entities.remove(e);
      viewer.scene.requestRender();
    },
  };
}
