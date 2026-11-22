// Live events on the globe: a pin per event, shaped by kind (never colour alone), at the event's position at the
// clock's time, and the track of anything that moves. An event appears once the clock reaches its first report.
// Storm names are always labelled (there are only ever a few); any other pin is named while hovered or selected.

import { ArcType, Cartesian2, Cartesian3, Color, Ellipsoid, EllipsoidalOccluder, JulianDate, NearFarScalar } from "@cesium/core";
import {
  CallbackPositionProperty,
  CallbackProperty,
  HorizontalOrigin,
  LabelStyle,
  PolylineDashMaterialProperty,
  SceneTransforms,
  VerticalOrigin,
  type CesiumWidget,
  type Entity,
} from "@cesium/engine";
import type { ScreenPoint } from "../globe/picking";
import { EVENT_INK, FONT, INK } from "../globe/ink";
import { appearsBy, positionAt } from "./track";
import { EVENT_KINDS, type EarthEvent, type EventKind } from "./types";

const PIN_PX = 16;
/** Below this the glyph's outline leaves no shape inside it. */
const MIN_PIN_PX = 10;
/** A quake's ring grows with magnitude: M4.5 is the smallest the feed lists. */
const QUAKE_PX_AT_MIN = 10;
const QUAKE_PX_PER_MAGNITUDE = 5;
const QUAKE_MIN_MAGNITUDE = 4.5;
const QUAKE_MAX_PX = 30;
const SELECTED_SCALE = 1.4;
const LABEL_MAX_CHARS = 34;
const LABEL_OFFSET = new Cartesian2(14, 0);
/** Drawn at twice the size it is shown, so it stays sharp on a high-density screen. */
const DENSITY = 2;

function pinSize(e: EarthEvent): number {
  if (e.kind !== "quake") return PIN_PX;
  const m = e.reports[0].magnitude?.value ?? QUAKE_MIN_MAGNITUDE;
  return Math.min(QUAKE_MAX_PX, Math.max(MIN_PIN_PX, Math.round(QUAKE_PX_AT_MIN + (m - QUAKE_MIN_MAGNITUDE) * QUAKE_PX_PER_MAGNITUDE)));
}

/** Storm: a ring with its eye. Volcano: a cone with a crater. Fire: a flame. Ice: a block. Quake: a ring. */
function drawShape(g: CanvasRenderingContext2D, kind: EventKind, s: number): void {
  const c = s / 2, r = s / 2 - 3;
  g.beginPath();
  if (kind === "storm" || kind === "quake") g.arc(c, c, r, 0, Math.PI * 2);
  else if (kind === "volcano") { g.moveTo(2, s - 3); g.lineTo(c - r * 0.3, 3); g.lineTo(c + r * 0.3, 3); g.lineTo(s - 2, s - 3); g.closePath(); }
  else if (kind === "fire") { g.moveTo(c, 2); g.quadraticCurveTo(s - 2, c, c + r * 0.7, s - 3); g.lineTo(c - r * 0.7, s - 3); g.quadraticCurveTo(2, c, c, 2); }
  else g.rect(3, 3, s - 6, s - 6);
}

const glyphs = new Map<string, HTMLCanvasElement>();
function glyph(kind: EventKind, px: number): HTMLCanvasElement {
  const key = `${kind}-${px}`;
  const known = glyphs.get(key);
  if (known) return known;
  const c = document.createElement("canvas");
  c.width = c.height = px * DENSITY;
  const g = c.getContext("2d");
  if (g) {
    g.scale(DENSITY, DENSITY);
    drawShape(g, kind, px);
    g.lineWidth = 3;
    g.strokeStyle = INK.halo;
    g.stroke();
    if (kind === "quake") { g.lineWidth = 2; g.strokeStyle = EVENT_INK.quake; g.stroke(); }
    else { g.fillStyle = EVENT_INK[kind]; g.fill(); }
    if (kind === "storm" || kind === "quake") {
      g.beginPath();
      g.arc(px / 2, px / 2, kind === "storm" ? 2.5 : 1.5, 0, Math.PI * 2);
      g.fillStyle = kind === "storm" ? INK.halo : EVENT_INK.quake;
      g.fill();
    }
  }
  glyphs.set(key, c);
  return c;
}

const msOf = (time: JulianDate | undefined): number => (time ? JulianDate.toDate(time).getTime() : Date.now());

function labelText(e: EarthEvent): string {
  const chars = Array.from(e.title);
  return chars.length > LABEL_MAX_CHARS ? `${chars.slice(0, LABEL_MAX_CHARS - 1).join("").trimEnd()}…` : chars.join("");
}

export interface EventLayer {
  /** Every event pin on screen now, for the click and hover hit test. */
  screenPoints: () => ScreenPoint[];
  highlight: (selected: string | null, hovered: string | null) => void;
  setKinds: (kinds: Readonly<Record<EventKind, boolean>>) => void;
  /** Whether the marks are drawn at all (globe/reveal.ts decides); hidden marks cannot be hovered or clicked. */
  setVisible: (on: boolean) => void;
  /** How many events are loaded, drawn or not: for the tests. */
  drawnCount: () => number;
  /** Draws these events: new ones are added, gone ones removed, unchanged ones left alone (a feed arriving or
   * being asked again rebuilds nothing). */
  update: (events: readonly EarthEvent[]) => void;
  stop: () => void;
}

/** The reports a track has passed by the clock's time, ending at where it is now: the part still to come is not
 * drawn ahead of the pin. Recomputed at most once a simulated minute. */
function passedTrack(e: EarthEvent): (time: JulianDate | undefined) => Cartesian3[] {
  let minute = Number.NaN;
  let points: Cartesian3[] = [];
  return (time) => {
    const ms = msOf(time);
    const m = Math.floor(ms / 60_000);
    if (m === minute) return points;
    minute = m;
    const now = positionAt(e.reports, ms);
    points = [...e.reports.filter((r) => r.at < ms), now].map((r) => Cartesian3.fromDegrees(r.lon, r.lat, 0));
    return points;
  };
}

export function addEvents(viewer: CesiumWidget): EventLayer {
  const kinds = Object.fromEntries(EVENT_KINDS.map((k) => [k, true])) as Record<EventKind, boolean>;
  const pinned = new Set<string>();
  const drawn = new Map<string, { event: EarthEvent; entities: Entity[] }>();
  let selected: string | null = null;
  let visible = false;
  const shownAt = (e: EarthEvent, ms: number) => visible && kinds[e.kind] && appearsBy(e, ms);
  const where = (e: EarthEvent, ms: number, result?: Cartesian3) => {
    const p = positionAt(e.reports, ms);
    return Cartesian3.fromDegrees(p.lon, p.lat, 0, undefined, result);
  };

  function addEvent(e: EarthEvent): Entity[] {
    const px = pinSize(e);
    const pin = viewer.entities.add({
      id: `evt-${e.id}`,
      name: e.title,
      position: e.reports.length > 1
        ? new CallbackPositionProperty((time, result) => where(e, msOf(time), result), false)
        : where(e, e.reports[0].at),
      billboard: {
        show: new CallbackProperty((time) => shownAt(e, msOf(time)), false),
        image: glyph(e.kind, px), width: px, height: px,
        scale: new CallbackProperty(() => (selected === e.id ? SELECTED_SCALE : 1), false),
        verticalOrigin: VerticalOrigin.CENTER,
      },
      label: {
        show: new CallbackProperty((time) => shownAt(e, msOf(time)) && (e.kind === "storm" || pinned.has(e.id)), false),
        text: labelText(e),
        font: FONT.label,
        fillColor: Color.fromCssColorString(EVENT_INK[e.kind]),
        outlineColor: Color.fromCssColorString(INK.halo).withAlpha(0.85),
        outlineWidth: 3,
        style: LabelStyle.FILL_AND_OUTLINE,
        horizontalOrigin: HorizontalOrigin.LEFT,
        pixelOffset: LABEL_OFFSET,
        scaleByDistance: new NearFarScalar(1.5e6, 1.0, 4.0e7, 0.7),
      },
    });
    if (e.reports.length < 2) return [pin];
    const track = viewer.entities.add({
      id: `evt-track-${e.id}`,
      polyline: {
        show: new CallbackProperty((time) => shownAt(e, msOf(time)), false),
        positions: new CallbackProperty(passedTrack(e), false),
        width: new CallbackProperty(() => (selected === e.id ? 3 : 2), false),
        material: e.kind === "ice"
          ? new PolylineDashMaterialProperty({ color: Color.fromCssColorString(EVENT_INK.ice).withAlpha(0.8), dashLength: 10 })
          : Color.fromCssColorString(EVENT_INK[e.kind]).withAlpha(0.85),
        arcType: ArcType.GEODESIC,
      },
    });
    return [pin, track];
  }

  const remove = (id: string) => {
    const known = drawn.get(id);
    drawn.delete(id);
    if (known && !viewer.isDestroyed()) for (const entity of known.entities) viewer.entities.remove(entity);
  };

  return {
    screenPoints: () => {
      const { scene, camera, clock } = viewer;
      const ms = msOf(clock.currentTime);
      const occluder = new EllipsoidalOccluder(Ellipsoid.WGS84, camera.positionWC);
      return [...drawn.values()].flatMap(({ event: e }) => {
        if (!shownAt(e, ms)) return [];
        const at = where(e, ms);
        const win = occluder.isPointVisible(at) ? SceneTransforms.worldToWindowCoordinates(scene, at) : undefined;
        return win ? [{ id: `evt-${e.id}`, kind: "event" as const, label: e.title, x: win.x, y: win.y }] : [];
      });
    },
    highlight: (sel, hovered) => {
      selected = sel;
      pinned.clear();
      for (const id of [sel, hovered]) if (id) pinned.add(id);
      viewer.scene.requestRender();
    },
    setKinds: (next) => {
      Object.assign(kinds, next);
      viewer.scene.requestRender();
    },
    setVisible: (on) => {
      visible = on;
      viewer.scene.requestRender();
    },
    drawnCount: () => drawn.size,
    update: (events) => {
      const next = new Map(events.map((e) => [e.id, e]));
      for (const [id, known] of [...drawn]) if (next.get(id) !== known.event) remove(id);
      for (const [id, e] of next) {
        if (drawn.has(id)) continue;
        try {
          drawn.set(id, { event: e, entities: addEvent(e) });
        } catch {
          remove(id); // one event the globe cannot draw is left out; the rest still are
        }
      }
      viewer.scene.requestRender();
    },
    stop: () => { for (const id of [...drawn.keys()]) remove(id); },
  };
}
