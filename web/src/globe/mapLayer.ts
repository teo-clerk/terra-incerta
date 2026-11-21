// Borders, coastlines and names drawn by the page itself (Cesium primitives, not tiles): a few hundred border lines
// once, and at most MAX_LABELS names at a time, chosen for the camera's height and laid out so none overlap.

import { Cartesian2, Cartesian3, Color, Ellipsoid, EllipsoidalOccluder, NearFarScalar } from "@cesium/core";
import {
  HorizontalOrigin,
  LabelCollection,
  LabelStyle,
  Material,
  PointPrimitiveCollection,
  PolylineCollection,
  SceneTransforms,
  VerticalOrigin,
  type CesiumWidget,
  type Label,
  type PointPrimitive,
} from "@cesium/engine";
import type { PlaceIndex } from "../place/search";
import { chooseLabels, decodeLine, eligible, type Basemap, type Box, type LabelCandidate, type LabelKind } from "./basemap";

const LAYOUT_MS = 250;
/** The 1:110 million coastline is kilometres off once you zoom in, where the imagery shows the real coast. */
const COASTS_ABOVE_KM = 3_000;
const LINE_HEIGHT_M = 200;
const R_KM = 6_371;
const INK = { flap: "#f3f0e7", dim: "#b9b5aa", board: "#0d0e10" };
const FONT: Record<LabelKind, string> = {
  sea: "500 11px 'Martian Mono Variable', ui-monospace, monospace",
  country: "800 12px 'Atkinson Hyperlegible Next Variable', system-ui, sans-serif",
  city: "600 12px 'Atkinson Hyperlegible Next Variable', system-ui, sans-serif",
};
const CHAR_PX: Record<LabelKind, number> = { sea: 7, country: 7.6, city: 6.6 };
const LABEL_H = 16;
/** Names and town dots are pulled toward the camera so border lines near the ground pass under them. */
const NAME_EYE_OFFSET = new Cartesian3(0, 0, -30_000);
/** A name is printed only where the ground faces the camera at least this much (cosine of the view angle):
 * grazing names at the rim would hang off the edge of the globe. */
const MIN_FACING = 0.3;

interface Source { id: string; text: string; kind: LabelKind; value: number; lat: number; lon: number; position: Cartesian3 }

export interface MapLayer {
  setVisible: (on: boolean) => void;
  setPlaces: (index: PlaceIndex | null) => void;
  stop: () => void;
}

function lines(collection: PolylineCollection, encoded: number[][], scale: number, colour: Color, width: number): void {
  for (const line of encoded) {
    const degrees = decodeLine(line, scale);
    const positions = Cartesian3.fromDegreesArrayHeights(degrees.flatMap((v, i) => (i % 2 ? [v, LINE_HEIGHT_M] : [v])));
    // Each line owns its material: a polyline destroys its material with itself, so a shared one is destroyed twice and
    // the throw stops the globe's teardown halfway, which took the whole page down on leaving the globe.
    collection.add({ positions, width, material: Material.fromType("Color", { color: colour }) });
  }
}

const source = (id: string, text: string, kind: LabelKind, value: number, lon: number, lat: number): Source =>
  ({ id, text, kind, value, lat, lon, position: Cartesian3.fromDegrees(lon, lat, 0) });

function staticSources(b: Basemap): Source[] {
  return [
    ...b.seas.map(([name, lon, lat, rank], i) => source(`s${i}`, name.toUpperCase(), "sea", rank, lon, lat)),
    ...b.countries.map(([name, lon, lat, rank], i) => source(`c${i}`, name.toUpperCase(), "country", rank, lon, lat)),
  ];
}

function citySources(index: PlaceIndex | null): Source[] {
  return index ? index.places.map(([name, , lat, lon, pop], i) => source(`p${i}`, name, "city", pop, lon, lat)) : [];
}

/** Seas and countries first (they say where you are), then towns by size. */
const priority = (s: Source): number => (s.kind === "sea" ? s.value : s.kind === "country" ? 10 + s.value : 100 - Math.log10(s.value + 10));

/** ``taken`` reports screen boxes already in use (satellite labels): names keep clear of them. */
export function addMapLayer(viewer: CesiumWidget, basemap: Basemap, taken: () => Box[]): MapLayer {
  const scene = viewer.scene;
  const polylines = scene.primitives.add(new PolylineCollection()) as PolylineCollection;
  lines(polylines, basemap.borders, basemap.scale, Color.fromCssColorString(INK.flap).withAlpha(0.38), 1);
  const coasts = scene.primitives.add(new PolylineCollection()) as PolylineCollection;
  lines(coasts, basemap.coastlines, basemap.scale, Color.fromCssColorString(INK.dim).withAlpha(0.35), 1);
  const labels = scene.primitives.add(new LabelCollection({ scene })) as LabelCollection;
  const dots = scene.primitives.add(new PointPrimitiveCollection()) as PointPrimitiveCollection;
  // Under everything else the globe draws (satellites, their paint, the place sign): lines, then dots, then names.
  for (const p of [labels, dots, polylines, coasts]) scene.primitives.lowerToBottom(p);
  const fixed = staticSources(basemap);
  let cities: Source[] = [];
  const shown = new Map<string, { label: Label; dot?: PointPrimitive }>();
  let last = Number.NEGATIVE_INFINITY;
  let visible = true;

  const add = (s: Source) => {
    const isCity = s.kind === "city";
    const label = labels.add({
      position: s.position,
      text: s.text,
      font: FONT[s.kind],
      fillColor: Color.fromCssColorString(s.kind === "sea" ? INK.dim : INK.flap).withAlpha(s.kind === "sea" ? 0.55 : s.kind === "country" ? 0.8 : 0.95),
      outlineColor: Color.fromCssColorString(INK.board).withAlpha(0.85),
      outlineWidth: s.kind === "sea" ? 2 : 3,
      style: LabelStyle.FILL_AND_OUTLINE,
      horizontalOrigin: isCity ? HorizontalOrigin.LEFT : HorizontalOrigin.CENTER,
      verticalOrigin: VerticalOrigin.CENTER,
      pixelOffset: isCity ? new Cartesian2(7, 0) : Cartesian2.ZERO,
      translucencyByDistance: new NearFarScalar(2e7, 1, 4e7, 0.6),
      eyeOffset: NAME_EYE_OFFSET,
    });
    const dot = isCity
      ? dots.add({ position: s.position, pixelSize: 4, color: Color.fromCssColorString(INK.flap), outlineColor: Color.fromCssColorString(INK.board), outlineWidth: 1.5 })
      : undefined;
    shown.set(s.id, { label, dot });
  };

  const layout = () => {
    const wall = performance.now();
    if (!visible || wall - last < LAYOUT_MS) return;
    last = wall;
    const camera = viewer.camera;
    const heightKm = camera.positionCartographic.height / 1000;
    coasts.show = heightKm >= COASTS_ABOVE_KM;
    const camLat = (camera.positionCartographic.latitude * 180) / Math.PI;
    const horizonDeg = (Math.acos(R_KM / (R_KM + heightKm)) * 180) / Math.PI + 3;
    const occluder = new EllipsoidalOccluder(Ellipsoid.WGS84, camera.positionWC);
    const toCamera = new Cartesian3();
    const up = new Cartesian3();
    const facing = (p: Cartesian3): number => {
      Cartesian3.normalize(Cartesian3.subtract(camera.positionWC, p, toCamera), toCamera);
      return Cartesian3.dot(Ellipsoid.WGS84.geodeticSurfaceNormal(p, up), toCamera);
    };
    const width = scene.canvas.clientWidth, height = scene.canvas.clientHeight;
    const byId = new Map<string, Source>();
    const candidates: LabelCandidate[] = [];
    for (const s of [...fixed, ...cities]) {
      if (Math.abs(s.lat - camLat) > horizonDeg || !eligible(s.kind, s.value, heightKm)) continue;
      if (!occluder.isPointVisible(s.position) || facing(s.position) < MIN_FACING) continue;
      const win = SceneTransforms.worldToWindowCoordinates(scene, s.position);
      if (!win) continue;
      const w = s.text.length * CHAR_PX[s.kind] + 8;
      // A town's name sits to the right of its dot: centre the box on where the text is.
      const x = s.kind === "city" ? win.x + 7 + w / 2 : win.x;
      byId.set(s.id, s);
      candidates.push({ id: s.id, text: s.text, kind: s.kind, priority: priority(s), x, y: win.y, w, h: LABEL_H });
    }
    const keep = new Set(chooseLabels(candidates, width, height, taken()));
    for (const [id, item] of shown) {
      if (keep.has(id)) continue;
      labels.remove(item.label);
      if (item.dot) dots.remove(item.dot);
      shown.delete(id);
    }
    for (const id of keep) if (!shown.has(id)) add(byId.get(id)!);
  };
  const stopLayout = scene.preRender.addEventListener(layout);

  return {
    setVisible: (on) => {
      visible = on;
      polylines.show = on;
      coasts.show = on;
      labels.show = on;
      dots.show = on;
      last = Number.NEGATIVE_INFINITY;
    },
    setPlaces: (index) => { cities = citySources(index); last = Number.NEGATIVE_INFINITY; },
    stop: () => {
      stopLayout();
      if (scene.isDestroyed()) return;
      scene.primitives.remove(polylines);
      scene.primitives.remove(coasts);
      scene.primitives.remove(labels);
      scene.primitives.remove(dots);
    },
  };
}
