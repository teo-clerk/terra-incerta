// The fleet on the globe. Each satellite is propagated with SGP4 at the clock's time, every frame. What each one
// has imaged is painted by the CoveragePainter; a satellite whose elements are past their age limit is not drawn.

import { ArcType, Cartesian2, Cartesian3, Color, Ellipsoid, EllipsoidalOccluder, JulianDate, NearFarScalar, Rectangle } from "@cesium/core";
import {
  CallbackPositionProperty,
  CallbackProperty,
  HorizontalOrigin,
  ImageMaterialProperty,
  LabelStyle,
  PolylineDashMaterialProperty,
  SceneTransforms,
  VerticalOrigin,
  type CesiumWidget,
  type Entity,
} from "@cesium/engine";
import { FONT, INK } from "../globe/ink";
import { textWidth } from "../globe/measure";
import { clusters, tandemLabel, type ScreenPoint } from "../globe/picking";
import { bandHalfKm, bandPoints } from "./band";
import { positionUnreliable, subPoint, gate, type ErrorLaw, type GroundPoint, type Tracked } from "./orbit";
import { CoveragePainter, inkFor } from "./paint";


const TRACK_REFRESH_MS = 60_000;
/** At ×600 and faster a simulated minute passes every frame: rebuild a track at most this often in wall time. */
const TRACK_MIN_WALL_MS = 250;
const LABEL_LAYOUT_MS = 200;
/** Room kept round a label's measured text, and its offset from the dot. */
const LABEL_PAD_PX = 8;
const LABEL_OFFSET_PX = 12;
const RIGHT_OFFSET = new Cartesian2(LABEL_OFFSET_PX, 0);
const LEFT_OFFSET = new Cartesian2(-LABEL_OFFSET_PX, 0);
/** The place sign is pulled up to this far toward the camera so lines drawn near the ground never cross it; still far
 * less than the Earth's radius, so the globe hides it when its point is on the far side. Close up it is pulled at
 * most half-way to the camera: pulled past the camera it would not be drawn at all. */
const SIGN_LIFT_M = 50_000;
const SIGN_LIFT_SHARE = 0.5;
const LABEL_H_PX = 20;
const LABEL_GAP_PX = 4;
const TRACK_AHEAD_MIN = 45;
const GLYPH_PX = 18;
const SELECTED_SCALE = 1.5;
/** Riding along: Cesium follows a satellite in its orbit's frame (x along the velocity, z away from the Earth), so the
 * camera sits 1,500 km behind it and 900 km above, looking down along its path at the strip it paints. */
const RIDE_ALONG_OFFSET = new Cartesian3(-1_500_000, 0, 900_000);
/** The uncertainty band (band.ts): a wide, pale line along the path, under the dot, in the dot's own ink. */
const BAND_PX = 8;
const BAND_ALPHA = 0.3;
/** Lifted a little above the ellipsoid so the coverage texture never fights the imagery for depth. */
const PAINT_HEIGHT_M = 1_500;
const PAINT_ALPHA_FAR = 0.62;
const PAINT_ALPHA_NEAR = 0.22;

/** The paint is a whole-Earth story: strong from far away, a light wash once you are looking at a region. */
export function paintAlpha(heightKm: number): number {
  const t = Math.min(1, Math.max(0, (heightKm - 1_500) / 8_500));
  return PAINT_ALPHA_NEAR + (PAINT_ALPHA_FAR - PAINT_ALPHA_NEAR) * t;
}

const dateOf = (time: JulianDate | undefined): Date => (time ? JulianDate.toDate(time) : new Date());

function cached<T>(refreshMs: number, compute: (d: Date) => T): (time: JulianDate | undefined) => T {
  let key = Number.NaN;
  let value: T;
  return (time) => {
    const d = dateOf(time);
    const k = Math.floor(d.getTime() / refreshMs);
    if (k !== key) {
      key = k;
      value = compute(d);
    }
    return value;
  };
}

/** Like ``cached``, but a change of simulated time is acted on at most every ``minWallMs`` of real time; a pending
 * change is picked up on a later frame, so a paused clock still ends with an up-to-date value. */
function cachedThrottled<T>(refreshMs: number, minWallMs: number, compute: (d: Date) => T): (time: JulianDate | undefined) => T {
  let key = Number.NaN;
  let wall = Number.NEGATIVE_INFINITY;
  let value: T;
  return (time) => {
    const d = dateOf(time);
    const k = Math.floor(d.getTime() / refreshMs);
    const now = performance.now();
    if (k !== key && now - wall >= minWallMs) {
      key = k;
      wall = now;
      value = compute(d);
    }
    return value;
  };
}

type Box = { x: number; y: number; w: number; h: number; owner?: number };
const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.w + LABEL_GAP_PX && b.x < a.x + a.w + LABEL_GAP_PX && a.y < b.y + b.h + LABEL_GAP_PX && b.y < a.y + a.h + LABEL_GAP_PX;

/** Where the place sign is, so satellite labels keep clear of it. */
const SIGNS = new WeakMap<CesiumWidget, { position: Cartesian3; w: number; h: number }>();

interface LabelSlot { t: Tracked; position: CallbackPositionProperty; text: string; rank: number }
type Projected = { slot: LabelSlot; x: number; y: number };

/** Where each satellite is on screen now: not behind the Earth, not unplaceable from stale orbit data. */
function project(viewer: CesiumWidget, slots: readonly LabelSlot[]): Projected[] {
  const { scene, camera, clock } = viewer;
  const occluder = new EllipsoidalOccluder(Ellipsoid.WGS84, camera.positionWC);
  const d = JulianDate.toDate(clock.currentTime);
  return slots.flatMap((slot) => {
    if (positionUnreliable(slot.t, d)) return [];
    const at = slot.position.getValue(clock.currentTime);
    const win = at && occluder.isPointVisible(at) ? SceneTransforms.worldToWindowCoordinates(scene, at) : undefined;
    return win ? [{ slot, x: win.x, y: win.y }] : [];
  });
}

/** Decides which satellite labels to show: none unless the satellites' detail is asked for (their tab or a card is
 * open), and then not behind the Earth, not clipped by the edge of the window, not on the place sign, and not on a
 * label of higher rank (operational, then testing; nearer the centre first). Retired satellites are labelled only
 * when hovered or selected, which always keep theirs. Markers drawn on top of each other (a tandem
 * pair 30 s apart) share one label naming both. Recomputed a few times a second, not every frame. */
class LabelLayout {
  readonly shown = new Set<number>();
  readonly text = new Map<number, string>();
  readonly pinned = new Set<number>();
  /** Names, tracks and painted strips for every satellite; when false, dots only (globe/reveal.ts decides). */
  detail = false;
  /** Which side of its marker each shown label sits on: right unless that side is taken. */
  readonly left = new Set<number>();
  selected: number | null = null;
  private last = Number.NEGATIVE_INFINITY;
  constructor(private readonly viewer: CesiumWidget, private readonly slots: LabelSlot[]) {}

  /** Lay out again on the next frame, not after the throttle: the pointer just moved onto a satellite. */
  invalidate(): void { this.last = Number.NEGATIVE_INFINITY; }

  update(): void {
    const wall = performance.now();
    if (wall - this.last < LABEL_LAYOUT_MS) return;
    this.last = wall;
    const { scene, camera } = this.viewer;
    const occluder = new EllipsoidalOccluder(Ellipsoid.WGS84, camera.positionWC);
    const width = scene.canvas.clientWidth, height = scene.canvas.clientHeight;
    const onScreen = project(this.viewer, this.slots);
    const half = GLYPH_PX / 2;
    const taken: Box[] = onScreen.map((s) => ({ x: s.x - half, y: s.y - half, w: GLYPH_PX, h: GLYPH_PX, owner: s.slot.t.record.norad }));
    const sign = SIGNS.get(this.viewer);
    const signWin = sign && occluder.isPointVisible(sign.position) ? SceneTransforms.worldToWindowCoordinates(scene, sign.position) : undefined;
    if (sign && signWin) taken.push({ x: signWin.x - sign.w / 2, y: signWin.y - sign.h - 8, w: sign.w, h: sign.h + 8 });
    const centre = (s: { x: number; y: number }) => Math.hypot(s.x - width / 2, s.y - height / 2);
    const order = (a: Projected, b: Projected) =>
      Number(this.pinned.has(b.slot.t.record.norad)) - Number(this.pinned.has(a.slot.t.record.norad)) ||
      a.slot.rank - b.slot.rank || centre(a) - centre(b);
    // One label per group of overlapping markers, carried by its first member in label order.
    const heads = clusters(onScreen, GLYPH_PX).map((group) => {
      const sorted = [...group].sort(order);
      return { head: sorted[0], text: tandemLabel(sorted.map((g) => g.slot.text)), members: sorted };
    });
    this.shown.clear();
    this.text.clear();
    this.left.clear();
    for (const { head, text, members } of [...heads].sort((a, b) => order(a.head, b.head))) {
      const norad = head.slot.t.record.norad;
      const owners = new Set(members.map((m) => m.slot.t.record.norad));
      const w = textWidth(text, FONT.label) + LABEL_PAD_PX;
      const right = { x: head.x + LABEL_OFFSET_PX - LABEL_PAD_PX / 2, y: head.y - LABEL_H_PX / 2, w, h: LABEL_H_PX };
      const left = { ...right, x: head.x - LABEL_OFFSET_PX + LABEL_PAD_PX / 2 - w };
      const fits = (box: Box) => box.x >= 0 && box.x + box.w <= width && box.y >= 0 && box.y + box.h <= height &&
        !taken.some((b) => !(b.owner !== undefined && owners.has(b.owner)) && overlaps(box, b));
      const forced = this.pinned.has(norad);
      if (!forced && !this.detail) continue;
      // Retired satellites keep their grey marker; their names would only crowd the live ones, so they wait for a hover.
      if (!forced && head.slot.t.record.status === "ended") continue;
      const box = fits(right) ? right : fits(left) ? left : forced ? right : null;
      if (!box) continue;
      taken.push(box);
      this.shown.add(norad);
      this.text.set(norad, text);
      if (box === left) this.left.add(norad);
    }
  }
}

/** Imaging first, then being tested, then anything else not imaging; retired last, so it never heads a group over a live one. */
const labelRank = (t: Tracked): number =>
  t.record.draws_footprint ? 0 : t.record.status === "commissioning" ? 1 : t.record.status === "ended" ? 3 : 2;

/** White: imaging (the strip it paints says camera or radar). Grey: not imaging. Hollow: a track only. */
export function glyphColour(t: Tracked): string {
  return t.record.draws_footprint ? INK.label : INK.idle;
}

function glyph(colour: string, hollow: boolean): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = GLYPH_PX;
  const g = c.getContext("2d");
  if (!g) return c;
  // A dot with a dark rim, so it reads over cloud as well as over the night side.
  const m = GLYPH_PX / 2;
  g.beginPath();
  g.arc(m, m, GLYPH_PX / 2 - 4, 0, Math.PI * 2);
  g.lineWidth = 3;
  g.strokeStyle = INK.halo;
  g.stroke();
  if (hollow) {
    g.lineWidth = 2;
    g.strokeStyle = colour;
    g.stroke();
  } else {
    g.fillStyle = colour;
    g.fill();
  }
  return c;
}

function label(t: Tracked): string {
  const name = t.record.name.replace(" Michael Freilich", "");
  // A satellite still being tested is drawn grey (not imaging) and its card says so; the label stays short.
  return t.record.status === "ended" ? `${name} · retired` : name;
}

function groundTrack(t: Tracked, d: Date): Cartesian3[] {
  if (!gate(t, d).draw) return [];
  const out: Cartesian3[] = [];
  for (let m = 0; m <= TRACK_AHEAD_MIN; m += 1) {
    const p = subPoint(t, new Date(d.getTime() + m * 60_000));
    if (p) out.push(Cartesian3.fromDegrees(p.lon, p.lat, 0));
  }
  return out;
}

function satellitePosition(t: Tracked): CallbackPositionProperty {
  return new CallbackPositionProperty((time, result) => {
    const p = subPoint(t, dateOf(time));
    return p ? Cartesian3.fromDegrees(p.lon, p.lat, p.heightKm * 1000, undefined, result) : undefined;
  }, false);
}

/** Where the satellite may really be: its measured error at its elements' age, ahead and behind along its path, drawn
 * when its track is (every track with the detail, otherwise the selected or hovered one's). */
function addBand(viewer: CesiumWidget, t: Tracked, layout: LabelLayout, law: ErrorLaw, colour: string): Entity {
  const norad = t.record.norad;
  return viewer.entities.add({
    id: `band-${norad}`,
    polyline: {
      show: new CallbackProperty(() => layout.detail || layout.pinned.has(norad), false),
      positions: new CallbackProperty((time) => {
        const d = dateOf(time);
        const km = positionUnreliable(t, d) ? null : bandHalfKm(law, t, d);
        const points = km === null ? null : bandPoints(t.satrec, d, km);
        return points ? points.map((p) => new Cartesian3(p.x, p.y, p.z)) : [];
      }, false),
      width: BAND_PX,
      material: Color.fromCssColorString(colour).withAlpha(BAND_ALPHA),
      arcType: ArcType.NONE,
    },
  });
}

function addSatellite(viewer: CesiumWidget, slot: LabelSlot, layout: LabelLayout, law: ErrorLaw | null): Entity[] {
  const { t, position } = slot;
  const colour = glyphColour(t);
  const hollow = t.record.draws_footprint && inkFor(t.record) === null;
  const visible = new CallbackProperty(cached(1_000, (d) => !positionUnreliable(t, d)), false);
  const norad = t.record.norad;
  const sat = viewer.entities.add({
    id: `sat-${norad}`,
    name: t.record.name,
    position,
    viewFrom: RIDE_ALONG_OFFSET,
    billboard: {
      show: visible, image: glyph(colour, hollow), width: GLYPH_PX, height: GLYPH_PX,
      scale: new CallbackProperty(() => (layout.selected === norad ? SELECTED_SCALE : 1), false),
    },
    label: {
      show: new CallbackProperty(() => layout.shown.has(norad), false),
      text: new CallbackProperty(() => layout.text.get(norad) ?? slot.text, false),
      font: FONT.label,
      fillColor: Color.fromCssColorString(t.record.draws_footprint ? INK.label : INK.idle),
      // No box: a dark outline keeps the name readable over bright ground.
      outlineColor: Color.fromCssColorString(INK.halo).withAlpha(0.85),
      outlineWidth: 3,
      style: LabelStyle.FILL_AND_OUTLINE,
      horizontalOrigin: new CallbackProperty(() => (layout.left.has(norad) ? HorizontalOrigin.RIGHT : HorizontalOrigin.LEFT), false),
      pixelOffset: new CallbackProperty(() => (layout.left.has(norad) ? LEFT_OFFSET : RIGHT_OFFSET), false),
      scaleByDistance: new NearFarScalar(1.5e6, 1.0, 4.0e7, 0.7),
      // Drawn over the dashed tracks; the layout already hides any label whose satellite is behind the Earth.
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
  });
  const band = law ? [addBand(viewer, t, layout, law, colour)] : [];
  if (!t.record.draws_footprint) return [sat, ...band];
  const track = viewer.entities.add({
    id: `track-${t.record.norad}`,
    polyline: {
      // Every track with the detail; otherwise only the selected or hovered satellite's own.
      show: new CallbackProperty(() => layout.detail || layout.pinned.has(norad), false),
      positions: new CallbackProperty(cachedThrottled(TRACK_REFRESH_MS, TRACK_MIN_WALL_MS, (d) => groundTrack(t, d)), false),
      width: new CallbackProperty(() => (layout.selected === norad ? 3 : 1), false),
      material: new PolylineDashMaterialProperty({
        color: new CallbackProperty((_t, result) => Color.fromCssColorString(colour, result).withAlpha(layout.selected === norad ? 1 : 0.32, result), false),
        dashLength: 14,
      }),
      arcType: ArcType.NONE,
    },
  });
  return [sat, track, ...band];
}

function addCoverage(viewer: CesiumWidget, sats: Tracked[], shown: () => boolean): { entity: Entity | null; stop: () => void } {
  const painter = new CoveragePainter(sats);
  if (painter.isEmpty) return { entity: null, stop: () => undefined };
  let image = painter.image;
  const remove = viewer.scene.preRender.addEventListener(() => {
    if (painter.update(JulianDate.toDate(viewer.clock.currentTime))) image = painter.image;
  });
  const entity = viewer.entities.add({
    id: "coverage",
    rectangle: {
      show: new CallbackProperty(shown, false),
      coordinates: Rectangle.fromDegrees(-180, -90, 180, 90),
      height: PAINT_HEIGHT_M,
      material: new ImageMaterialProperty({
        image: new CallbackProperty(() => image, false),
        transparent: true,
        color: new CallbackProperty((_t, result) => Color.WHITE.withAlpha(paintAlpha(viewer.camera.positionCartographic.height / 1000), result), false),
      }),
    },
  });
  return { entity, stop: remove };
}

export interface SatelliteLayer {
  /** Every satellite on screen now, for the click and hover hit test. */
  screenPoints: () => ScreenPoint[];
  /** The selected satellite is drawn larger with a bold track; it and the hovered one always keep their labels. */
  highlight: (selected: number | null, hovered: number | null) => void;
  /** Names, tracks and painted strips for all (a tab or a card asks for them), or dots only. */
  setDetail: (on: boolean) => void;
  /** Whether this satellite's name is drawn now (the landing globe draws dots only). */
  nameShown: (norad: number) => boolean;
  /** How many satellite names are on screen now, and whether the strips are painted: for the tests. */
  shownNames: () => number;
  painting: () => boolean;
  stop: () => void;
}

/** ``law`` is the measured error model, for the uncertainty bands; null draws none. */
export function addSatellites(viewer: CesiumWidget, sats: Tracked[], law: ErrorLaw | null): SatelliteLayer {
  const slots = sats.map((t) => ({ t, position: satellitePosition(t), text: label(t), rank: labelRank(t) }));
  const layout = new LabelLayout(viewer, slots);
  const stopLayout = viewer.scene.preRender.addEventListener(() => layout.update());
  const added: Entity[] = slots.flatMap((slot) => addSatellite(viewer, slot, layout, law));
  const coverage = addCoverage(viewer, sats, () => layout.detail);
  if (coverage.entity) added.push(coverage.entity);
  return {
    screenPoints: () => project(viewer, slots).map(({ slot, x, y }) => ({
      id: `sat-${slot.t.record.norad}`, kind: "satellite", label: slot.t.record.name, x, y,
    })),
    highlight: (selected, hovered) => {
      const next = [selected, hovered].filter((n): n is number => n !== null);
      if (layout.selected === selected && next.length === layout.pinned.size && next.every((n) => layout.pinned.has(n))) return;
      layout.selected = selected;
      layout.pinned.clear();
      for (const n of next) layout.pinned.add(n);
      layout.invalidate();
      viewer.scene.requestRender();
    },
    setDetail: (on) => {
      if (layout.detail === on) return;
      layout.detail = on;
      layout.invalidate();
      viewer.scene.requestRender();
    },
    nameShown: (norad) => layout.shown.has(norad),
    shownNames: () => layout.shown.size,
    painting: () => layout.detail && coverage.entity !== null,
    stop: () => {
      stopLayout();
      coverage.stop();
      if (viewer.isDestroyed()) return;
      for (const e of added) viewer.entities.remove(e);
    },
  };
}

/** The chosen place's name on a dark pill, with a pointer drawn down to the spot. */
function signImage(text: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  const g = c.getContext("2d");
  if (!g) return c;
  g.font = FONT.sign;
  const padX = 12, h = 32, pointer = 10;
  const w = Math.ceil(g.measureText(text).width) + padX * 2;
  c.width = w;
  c.height = h + pointer + 2;
  g.font = FONT.sign;
  g.fillStyle = SIGN_FILL;
  g.beginPath();
  g.roundRect(0, 0, w, h, h / 2);
  g.moveTo(w / 2 - pointer, h - 0.5); g.lineTo(w / 2, h + pointer); g.lineTo(w / 2 + pointer, h - 0.5);
  g.fill();
  g.fillStyle = INK.label;
  g.textBaseline = "middle";
  g.fillText(text, padX, h / 2 + 1);
  return c;
}

/** A long place name would make a sign wider than a phone: it is cut with an ellipsis (the card has it whole). */
const SIGN_MAX_CHARS = 30;
/** The pill behind the place's name: the card's own thick material, solid here since the canvas cannot blur. */
const SIGN_FILL = "rgba(31, 35, 41, 0.92)";
const signText = (text: string): string => {
  const chars = Array.from(text);
  return chars.length > SIGN_MAX_CHARS ? `${chars.slice(0, SIGN_MAX_CHARS - 1).join("").trimEnd()}…` : chars.join("");
};

export function addPlaceSign(viewer: CesiumWidget, point: GroundPoint, text: string): () => void {
  const image = signImage(signText(text));
  const position = Cartesian3.fromDegrees(point.lon, point.lat, 0);
  SIGNS.set(viewer, { position, w: image.width, h: image.height });
  const marker = viewer.entities.add({
    id: "selection",
    position,
    // Not clamped to the relief: Cesium draws a clamped point as a billboard, which then takes the sign's place.
    // Primitives draw over the terrain (depthTestAgainstTerrain is off), so the dot shows on mountains too.
    point: { pixelSize: 9, color: Color.fromCssColorString(INK.optical), outlineColor: Color.fromCssColorString(INK.halo), outlineWidth: 3 },
    billboard: {
      image,
      width: image.width,
      height: image.height,
      verticalOrigin: VerticalOrigin.BOTTOM,
      pixelOffset: new Cartesian2(0, -8),
      eyeOffset: new CallbackProperty((_t, result) => {
        const lift = Math.min(SIGN_LIFT_M, SIGN_LIFT_SHARE * Cartesian3.distance(viewer.camera.positionWC, position));
        return Cartesian3.fromElements(0, 0, -lift, result);
      }, false),
    },
  });
  return () => {
    SIGNS.delete(viewer);
    if (!viewer.isDestroyed()) viewer.entities.remove(marker);
  };
}
