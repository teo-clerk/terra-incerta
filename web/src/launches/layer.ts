// Launches on the globe (fusion phase 4, stage 1): one mark per pad, an upward chevron in the launch ink (shape, not
// colour alone), drawn while one of its launches falls in the clock's span (a day before to two weeks after) and the
// event marks are revealed. The pad's soonest launch names it while hovered or selected.

import { Cartesian2, Cartesian3, Color, Ellipsoid, EllipsoidalOccluder, JulianDate, NearFarScalar } from "@cesium/core";
import { CallbackProperty, HorizontalOrigin, LabelStyle, SceneTransforms, VerticalOrigin, type CesiumWidget, type Entity } from "@cesium/engine";
import type { ScreenPoint } from "../globe/picking";
import { FAMILY_INK, FONT, INK } from "../globe/ink";
import { launchShownAt, padsOf, type Launch, type Pad } from "./launch";

const PIN_PX = 16;
const SELECTED_SCALE = 1.4;
const DENSITY = 2;
const LABEL_OFFSET = new Cartesian2(14, 0);
const LABEL_MAX_CHARS = 34;
/** At most this many marks are offered under a pointer. */
const MAX_NEAR = 10;

export interface LaunchHit extends ScreenPoint {
  d: number;
}

export interface LaunchLayer {
  /** The marks within ``radius`` px of a window point, nearest first: their pad's launch nearest the clock's time. */
  near: (x: number, y: number, radius: number) => LaunchHit[];
  highlight: (selected: string | null, hovered: string | null) => void;
  setVisible: (on: boolean) => void;
  /** Pads drawn at the clock's time: for the tests. */
  shownPads: () => number;
  stop: () => void;
}

let chevron: HTMLCanvasElement | null = null;
function glyph(): HTMLCanvasElement {
  if (chevron) return chevron;
  const c = document.createElement("canvas");
  c.width = c.height = PIN_PX * DENSITY;
  const g = c.getContext("2d");
  if (g) {
    const s = PIN_PX;
    g.scale(DENSITY, DENSITY);
    g.beginPath();
    g.moveTo(s / 2, 2);
    g.lineTo(s - 3, s - 2);
    g.lineTo(s / 2, s - 6);
    g.lineTo(3, s - 2);
    g.closePath();
    g.lineWidth = 3;
    g.strokeStyle = INK.halo;
    g.stroke();
    g.fillStyle = FAMILY_INK.launch;
    g.fill();
  }
  chevron = c;
  return c;
}

const msOf = (time: JulianDate | undefined): number => (time ? JulianDate.toDate(time).getTime() : Date.now());

/** The pad's launch to name and open: the first one still to come at the clock's time, else the latest. */
export function padLaunchAt(pad: Pad, ms: number): Launch | null {
  const shown = pad.launches.filter((l) => launchShownAt(l, ms));
  return shown.find((l) => l.netMs >= ms) ?? shown.at(-1) ?? null;
}

function cut(text: string): string {
  const chars = Array.from(text);
  return chars.length > LABEL_MAX_CHARS ? `${chars.slice(0, LABEL_MAX_CHARS - 1).join("").trimEnd()}…` : text;
}

export function addLaunches(viewer: CesiumWidget, launches: readonly Launch[]): LaunchLayer {
  const pads = padsOf(launches);
  let visible = false;
  let selected: string | null = null;
  let hovered: string | null = null;
  const onPad = (pad: Pad, id: string | null) => id !== null && pad.launches.some((l) => l.id === id);
  const shownAt = (pad: Pad, ms: number) => visible && padLaunchAt(pad, ms) !== null;
  const entities: Entity[] = pads.map((pad) => {
    const position = Cartesian3.fromDegrees(pad.lon, pad.lat, 0);
    return viewer.entities.add({
      id: `launch-${pad.key}`,
      position,
      billboard: {
        show: new CallbackProperty((time) => shownAt(pad, msOf(time)), false),
        image: glyph(), width: PIN_PX, height: PIN_PX,
        scale: new CallbackProperty(() => (onPad(pad, selected) ? SELECTED_SCALE : 1), false),
        verticalOrigin: VerticalOrigin.CENTER,
      },
      label: {
        show: new CallbackProperty((time) => shownAt(pad, msOf(time)) && (onPad(pad, selected) || onPad(pad, hovered)), false),
        text: new CallbackProperty((time) => cut(padLaunchAt(pad, msOf(time))?.name ?? ""), false),
        font: FONT.label,
        fillColor: Color.fromCssColorString(FAMILY_INK.launch),
        outlineColor: Color.fromCssColorString(INK.halo).withAlpha(0.85),
        outlineWidth: 3,
        style: LabelStyle.FILL_AND_OUTLINE,
        horizontalOrigin: HorizontalOrigin.LEFT,
        pixelOffset: LABEL_OFFSET,
        scaleByDistance: new NearFarScalar(1.5e6, 1.0, 4.0e7, 0.7),
      },
    });
  });

  return {
    near: (x, y, radius) => {
      const { scene, camera, clock } = viewer;
      const ms = msOf(clock.currentTime);
      const occluder = new EllipsoidalOccluder(Ellipsoid.WGS84, camera.positionWC);
      const hits: LaunchHit[] = [];
      for (const pad of pads) {
        const launch = shownAt(pad, ms) ? padLaunchAt(pad, ms) : null;
        if (!launch) continue;
        const at = Cartesian3.fromDegrees(pad.lon, pad.lat, 0);
        const win = occluder.isPointVisible(at) ? SceneTransforms.worldToWindowCoordinates(scene, at) : undefined;
        const d = win ? Math.hypot(win.x - x, win.y - y) : Number.POSITIVE_INFINITY;
        if (win && d <= radius) hits.push({ id: `launch-${launch.id}`, kind: "launch", label: launch.name, x: win.x, y: win.y, d });
      }
      return hits.sort((a, b) => a.d - b.d).slice(0, MAX_NEAR);
    },
    highlight: (sel, hov) => {
      selected = sel;
      hovered = hov;
      viewer.scene.requestRender();
    },
    setVisible: (on) => {
      visible = on;
      viewer.scene.requestRender();
    },
    shownPads: () => pads.filter((p) => shownAt(p, msOf(viewer.clock.currentTime))).length,
    stop: () => {
      if (viewer.isDestroyed()) return;
      for (const e of entities) viewer.entities.remove(e);
      viewer.scene.requestRender();
    },
  };
}
