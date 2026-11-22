// Idea from God's Eye View: src/layers/perimeters/
// Mapped fire perimeters on the globe (fusion phase 4, stage 2): each outline drawn on the ground in the perimeter
// ink while the clock is within two days of the file's time and the event marks are revealed. A perimeter that matches
// an EONET wildfire is drawn under that wildfire's own mark; one that matches none gets a hollow flame of its own (a
// shape, not a colour alone), which a click opens.

import { Cartesian2, Cartesian3, Color, Ellipsoid, EllipsoidalOccluder, JulianDate, NearFarScalar } from "@cesium/core";
import { ConstantProperty, HorizontalOrigin, LabelStyle, SceneTransforms, VerticalOrigin, type CesiumWidget, type Entity } from "@cesium/engine";
import type { ScreenPoint } from "../globe/picking";
import { FAMILY_INK, FONT, INK } from "../globe/ink";
import { perimeterShownAt, type Perimeter } from "./perimeter";

const PIN_PX = 16;
const DENSITY = 2;
const LINE_PX = 2;
const SELECTED_LINE_PX = 4;
const LABEL_OFFSET = new Cartesian2(14, 0);
const MAX_NEAR = 10;
const MINUTE_MS = 60_000;

export interface PerimeterHit extends ScreenPoint {
  d: number;
}

export interface PerimeterLayer {
  near: (x: number, y: number, radius: number) => PerimeterHit[];
  highlight: (selected: string | null) => void;
  setVisible: (on: boolean) => void;
  /** Outlines drawn now: for the tests. */
  shownOutlines: () => number;
  /** The perimeters an EONET wildfire's mark already stands for: their own marks hide (no rebuild). */
  setMatched: (matched: ReadonlySet<string>) => void;
  stop: () => void;
}

let flame: HTMLCanvasElement | null = null;
function glyph(): HTMLCanvasElement {
  if (flame) return flame;
  const c = document.createElement("canvas");
  c.width = c.height = PIN_PX * DENSITY;
  const g = c.getContext("2d");
  if (g) {
    const s = PIN_PX, m = s / 2, r = s / 2 - 3;
    g.scale(DENSITY, DENSITY);
    g.beginPath();
    g.moveTo(m, 2); g.quadraticCurveTo(s - 2, m, m + r * 0.7, s - 3); g.lineTo(m - r * 0.7, s - 3); g.quadraticCurveTo(2, m, m, 2);
    g.lineWidth = 4; g.strokeStyle = INK.halo; g.stroke();
    g.lineWidth = 2; g.strokeStyle = FAMILY_INK.perimeter; g.stroke();
  }
  flame = c;
  return c;
}

const ink = Color.fromCssColorString(FAMILY_INK.perimeter);

export function addPerimeters(viewer: CesiumWidget, perimeters: readonly Perimeter[], trueAtMs: number): PerimeterLayer {
  let visible = false;
  let matched: ReadonlySet<string> = new Set();
  let selected: string | null = null;
  let minute = Number.NaN;
  const clockMs = () => JulianDate.toDate(viewer.clock.currentTime).getTime();
  const drawn = perimeters.map((p) => {
    const outlines: Entity[] = p.rings.map((ring, i) => viewer.entities.add({
      // "/" is not allowed in a record's id, so no derived id can equal another record's own (perimeter-<id>).
      id: `perimeter/ring/${p.id}/${i}`,
      show: false,
      polyline: { positions: Cartesian3.fromDegreesArray(ring.flat()), width: LINE_PX, material: ink, clampToGround: true },
    }));
    const mark = viewer.entities.add({
      id: `perimeter-${p.id}`,
      show: false,
      position: Cartesian3.fromDegrees(p.centre[0], p.centre[1], 0),
      billboard: { image: glyph(), width: PIN_PX, height: PIN_PX, verticalOrigin: VerticalOrigin.CENTER },
      label: {
        show: false, text: p.name ?? "Unnamed fire", font: FONT.label, fillColor: ink,
        outlineColor: Color.fromCssColorString(INK.halo).withAlpha(0.85), outlineWidth: 3, style: LabelStyle.FILL_AND_OUTLINE,
        horizontalOrigin: HorizontalOrigin.LEFT, pixelOffset: LABEL_OFFSET, scaleByDistance: new NearFarScalar(1.5e6, 1.0, 4.0e7, 0.7),
      },
    });
    return { p, outlines, mark };
  });

  /** Shows what the clock's time and the reveal allow; called when either changes (the clock at most once a minute). */
  const apply = () => {
    if (viewer.isDestroyed()) return;
    const ms = clockMs();
    for (const { p, outlines, mark } of drawn) {
      const show = visible && perimeterShownAt(p, trueAtMs, ms);
      for (const o of outlines) o.show = show;
      mark.show = show && !matched.has(p.id);
    }
    viewer.scene.requestRender();
  };
  /** A selected perimeter's outline is wider and its mark named; only the two that change are rebuilt. */
  const select = (id: string | null) => {
    if (viewer.isDestroyed() || id === selected) return;
    for (const { p, outlines, mark } of drawn) {
      if (p.id !== id && p.id !== selected) continue;
      const on = p.id === id;
      for (const o of outlines) if (o.polyline) o.polyline.width = new ConstantProperty(on ? SELECTED_LINE_PX : LINE_PX);
      if (mark.label) mark.label.show = new ConstantProperty(on);
    }
    selected = id;
    viewer.scene.requestRender();
  };
  const stopTick = viewer.scene.preUpdate.addEventListener(() => {
    const m = Math.floor(clockMs() / MINUTE_MS);
    if (m === minute) return;
    minute = m;
    apply();
  });

  return {
    near: (x, y, radius) => {
      const { scene, camera } = viewer;
      const occluder = new EllipsoidalOccluder(Ellipsoid.WGS84, camera.positionWC);
      const hits: PerimeterHit[] = [];
      for (const { p, mark } of drawn) {
        if (!mark.show) continue;
        const at = Cartesian3.fromDegrees(p.centre[0], p.centre[1], 0);
        const win = occluder.isPointVisible(at) ? SceneTransforms.worldToWindowCoordinates(scene, at) : undefined;
        const d = win ? Math.hypot(win.x - x, win.y - y) : Number.POSITIVE_INFINITY;
        if (win && d <= radius) hits.push({ id: `perimeter-${p.id}`, kind: "perimeter", label: p.name ?? "Unnamed fire", x: win.x, y: win.y, d });
      }
      return hits.sort((a, b) => a.d - b.d).slice(0, MAX_NEAR);
    },
    highlight: select,
    setVisible: (on) => { visible = on; apply(); },
    setMatched: (set) => { matched = set; apply(); },
    shownOutlines: () => drawn.reduce((n, { outlines }) => n + outlines.filter((o) => o.show).length, 0),
    stop: () => {
      stopTick();
      if (viewer.isDestroyed()) return;
      for (const { outlines, mark } of drawn) {
        for (const o of outlines) viewer.entities.remove(o);
        viewer.entities.remove(mark);
      }
      viewer.scene.requestRender();
    },
  };
}
