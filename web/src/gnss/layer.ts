// The interference map on the globe (fusion phase 7, stage 4): each cell a hexagon on the ground in its band's ink
// (style.ts), all in one ground primitive built in Cesium's workers, faded in steps as the scan ages. A click is
// matched to a cell by the job's own grid (hexgrid.ts), not by picking, so a mark on top always wins and a low cell
// never takes the place's card away.

import { Cartesian3, Color, ColorGeometryInstanceAttribute, GeometryInstance, PolygonGeometry, PolygonHierarchy } from "@cesium/core";
import { ClassificationType, GroundPrimitive, PerInstanceColorAppearance, type CesiumWidget } from "@cesium/engine";
import { governorOf } from "../globe/renderGovernor";
import { gnssAt, type GnssCell, type LoadedGnss } from "./file";
import { cellShade, shadeOf, steppedAlpha, type Shade } from "./style";

export interface GnssDrawn {
  /** Drawn at the clock's time (the scan is in its span) and built. */
  shown: boolean;
  supported: boolean;
  cells: number;
  /** The fade now, in its steps (1 at first). */
  alpha: number;
  selected: string | null;
  shades: Record<Shade, number>;
}

export interface GnssLayer {
  setTime: (atMs: number, nowMs: number) => void;
  highlight: (id: string | null) => void;
  drawn: () => GnssDrawn;
  stop: () => void;
}

const HOLD = "gnss-cells";
/** The workers' build normally takes a second or two; past this the render governor is let go regardless. */
const HOLD_AT_MOST_MS = 20_000;
/** The selected cell is drawn this much stronger. */
const SELECTED_BOOST = 1.7;

function instanceOf(cell: GnssCell) {
  const ring = cell.ring.flatMap(([lat, lon]) => [lon, lat]);
  return new GeometryInstance({
    id: cell.id,
    geometry: new PolygonGeometry({ polygonHierarchy: new PolygonHierarchy(Cartesian3.fromDegreesArray(ring)) }),
    attributes: { color: ColorGeometryInstanceAttribute.fromColor(Color.TRANSPARENT) },
  });
}

export function addGnss(viewer: CesiumWidget, { records }: LoadedGnss): GnssLayer {
  const { scene } = viewer;
  const scanMs = Date.parse(records.scan.from);
  const shades = records.cells.reduce<Record<Shade, number>>((n, c) => ({ ...n, [shadeOf(c)]: n[shadeOf(c)] + 1 }),
    { few: 0, low: 0, medium: 0, high: 0 });
  const supported = GroundPrimitive.isSupported(scene) && records.cells.length > 0;
  const primitive = supported ? scene.primitives.add(new GroundPrimitive({
    geometryInstances: records.cells.map(instanceOf),
    appearance: new PerInstanceColorAppearance({ flat: true, translucent: true }),
    classificationType: ClassificationType.TERRAIN,
    allowPicking: false,
    asynchronous: true,
  })) as GroundPrimitive : null;
  let fade = 0;
  let selected: string | null = null;
  /** The fade and selection the cells' colours were last set for; null until the primitive is ready and painted. */
  let painted: { fade: number; selected: string | null } | null = null;
  let stopped = false;
  const governor = governorOf(viewer);
  if (primitive) governor?.hold(HOLD, true);
  const letGo = window.setTimeout(() => governor?.hold(HOLD, false), HOLD_AT_MOST_MS);
  const scratch = new Color();

  function paint(): void {
    if (!primitive?.ready || (painted && painted.fade === fade && painted.selected === selected)) return;
    for (const cell of records.cells) {
      const shade = cellShade(cell, fade);
      const alpha = cell.id === selected ? Math.min(0.85, shade.alpha * SELECTED_BOOST) : shade.alpha;
      const attrs = primitive.getGeometryInstanceAttributes(cell.id);
      if (attrs) attrs.color = ColorGeometryInstanceAttribute.toValue(Color.fromCssColorString(shade.css, scratch).withAlpha(alpha, scratch));
    }
    painted = { fade, selected };
    governor?.hold(HOLD, false);
    scene.requestRender();
  }
  const onRender = () => paint();
  scene.postRender.addEventListener(onRender);

  return {
    setTime(atMs, nowMs) {
      const at = gnssAt(scanMs, atMs, nowMs);
      const next = at.draw ? steppedAlpha(at.alpha) : 0;
      if (next === fade) return;
      fade = next;
      if (primitive) primitive.show = fade > 0;
      paint();
      scene.requestRender();
    },
    highlight(id) {
      selected = id;
      paint();
    },
    drawn: () => ({ shown: fade > 0 && !!primitive?.ready, supported, cells: records.cells.length, alpha: fade, selected, shades }),
    stop() {
      if (stopped) return;
      stopped = true;
      scene.postRender.removeEventListener(onRender);
      window.clearTimeout(letGo);
      governor?.hold(HOLD, false);
      if (primitive && !viewer.isDestroyed()) scene.primitives.remove(primitive);
      scene.requestRender();
    },
  };
}
