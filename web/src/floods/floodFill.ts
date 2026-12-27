// The flood extents' filled shapes on the ground: one GroundPrimitive an area (its polygons and their holes), built in
// Cesium's workers one area at a time and only for what a close view can show (reach.ts), so a phone never builds them
// all at once. The render governor is held while one is built, as the interference map holds it.

import { Cartesian3, Color, ColorGeometryInstanceAttribute, GeometryInstance, PolygonGeometry, PolygonHierarchy } from "@cesium/core";
import { ClassificationType, GroundPrimitive, PerInstanceColorAppearance, type CesiumWidget } from "@cesium/engine";
import { FAMILY_INK } from "../globe/ink";
import { governorOf } from "../globe/renderGovernor";
import { floodRecent, type Flood, type Ring } from "./flood";
import { FILL_BELOW_M, isSeen, nextFill } from "./reach";

const HOLD = "flood-fill";
/** A build normally takes a second or two; one past this has failed, and is given up so that the others get their turn. */
const GIVE_UP_MS = 30_000;
const RECENT_ALPHA = 0.55;
const OLDER_ALPHA = 0.3;
/** A camera that moved less than this between two frames is still. */
const STILL_WITHIN_M = 0.5;
/** The selected area's fill is this much stronger. */
const SELECTED_MORE = 0.25;

export interface FillState {
  /** Ids of the areas drawn at the clock's time: a new set each time it is worked out, so a change is seen at once. */
  shown: ReadonlySet<string>;
  selected: string | null;
  nowMs: number;
}

export interface FloodFills {
  /** Called after each frame: paints and shows what is built, and starts the next area the view wants once the camera
   * is still (a flight would build what it only passes over). */
  sync: (state: FillState) => void;
  /** The areas whose fill is on screen. */
  onScreen: () => Flood[];
  report: () => { built: string[]; building: string[]; filled: string[] };
  stop: () => void;
}

interface Fill {
  flood: Flood;
  primitive: GroundPrimitive;
  ids: string[];
  alpha: number;
}

const ink = Color.fromCssColorString(FAMILY_INK.flood);
const alphaOf = (f: Flood, { selected, nowMs }: FillState) => (floodRecent(f, nowMs) ? RECENT_ALPHA : OLDER_ALPHA) + (f.id === selected ? SELECTED_MORE : 0);
const hierarchy = (ring: Ring, holes: Ring[] = []): PolygonHierarchy =>
  new PolygonHierarchy(Cartesian3.fromDegreesArray(ring.flat()), holes.map((hole) => hierarchy(hole)));

function groundOf(f: Flood, alpha: number): { primitive: GroundPrimitive; ids: string[] } {
  const ids = f.polygons.map((_, i) => `flood/${f.id}/${i}`);
  const color = ColorGeometryInstanceAttribute.fromColor(ink.withAlpha(alpha, new Color()));
  const primitive = new GroundPrimitive({
    geometryInstances: f.polygons.map(([outline, ...holes], i) =>
      new GeometryInstance({ id: ids[i], geometry: new PolygonGeometry({ polygonHierarchy: hierarchy(outline, holes) }), attributes: { color } })),
    appearance: new PerInstanceColorAppearance({ flat: true, translucent: true }),
    classificationType: ClassificationType.TERRAIN,
    allowPicking: false,
    asynchronous: true,
  });
  return { primitive, ids };
}

export function addFills(viewer: CesiumWidget, floods: readonly Flood[]): FloodFills {
  const { scene, camera } = viewer;
  const supported = GroundPrimitive.isSupported(scene);
  const centres = new Map(floods.map((f) => [f.id, Cartesian3.fromDegrees(f.lon, f.lat)]));
  const byId = new Map(floods.map((f) => [f.id, f]));
  const fills = new Map<string, Fill>();
  const governor = governorOf(viewer);
  /** Areas whose build never finished: left out until one is opened again. */
  const givenUp = new Set<string>();
  let opened: string | null = null;
  const lastCamera = new Cartesian3();
  /** What was last worked out with the camera at rest and nothing left to do, or null. */
  let settled: FillState | null = null;
  let building: Fill | null = null;
  let patience = 0;

  const settle = () => {
    building = null;
    window.clearTimeout(patience);
    governor?.hold(HOLD, false);
  };
  const drop = (fill: Fill) => {
    if (fill === building) settle();
    fills.delete(fill.flood.id);
    if (viewer.isDestroyed()) return;
    scene.primitives.remove(fill.primitive);
    scene.requestRender();
  };
  /** A hidden page draws nothing, so its build cannot finish: the wait starts again. */
  const giveUpLater = (fill: Fill) => {
    patience = window.setTimeout(() => {
      if (fill !== building) return;
      if (document.hidden) { giveUpLater(fill); return; }
      givenUp.add(fill.flood.id);
      drop(fill);
    }, GIVE_UP_MS);
  };
  const build = (flood: Flood, alpha: number) => {
    const { primitive, ids } = groundOf(flood, alpha);
    scene.primitives.add(primitive);
    building = { flood, primitive, ids, alpha };
    fills.set(flood.id, building);
    governor?.hold(HOLD, true);
    giveUpLater(building);
    scene.requestRender();
  };
  const paint = (fill: Fill, show: boolean, alpha: number) => {
    if (fill.primitive.show === show && fill.alpha === alpha) return;
    if (fill.alpha !== alpha) {
      const value = ColorGeometryInstanceAttribute.toValue(ink.withAlpha(alpha, new Color()));
      for (const id of fill.ids) {
        const attributes = fill.primitive.getGeometryInstanceAttributes(id);
        if (attributes) attributes.color = value;
      }
    }
    fill.primitive.show = show;
    fill.alpha = alpha;
    scene.requestRender();
  };
  const onScreen = () => [...fills.values()].filter((f) => f !== building && f.primitive.show);

  /** Whether the camera is where it was at the last frame. */
  const still = (): boolean => {
    const same = Cartesian3.equalsEpsilon(camera.positionWC, lastCamera, 0, STILL_WITHIN_M);
    Cartesian3.clone(camera.positionWC, lastCamera);
    return same;
  };

  return {
    sync(state) {
      if (!supported || viewer.isDestroyed()) return;
      if (state.selected !== opened) {
        opened = state.selected;
        if (opened) givenUp.delete(opened);
      }
      const wasBuilding = building;
      if (building?.primitive.ready) settle();
      const resting = still();
      // A resting globe with a running clock draws every frame: with nothing changed there is nothing to work out.
      if (resting && !wasBuilding && settled?.shown === state.shown && settled.selected === state.selected) return;
      settled = null;
      const height = camera.positionCartographic.height;
      const close = height < FILL_BELOW_M;
      // A hidden primitive never gets ready: one no longer wanted is let go instead, so it does not hold the queue.
      if (building && !(close && state.shown.has(building.flood.id))) drop(building);
      for (const fill of fills.values()) if (fill !== building) paint(fill, close && state.shown.has(fill.flood.id), alphaOf(fill.flood, state));
      if (building) return;
      if (!resting) { scene.requestRender(); return; }  // One more frame, to see the camera at rest.
      if (!close) { settled = state; return; }
      const wanted = (f: Flood) => state.shown.has(f.id) && !givenUp.has(f.id) && isSeen(f.bbox, height);
      const distances = new Map(floods.map((f) =>
        [f.id, wanted(f) ? Cartesian3.distance(camera.positionWC, centres.get(f.id)!) : Number.POSITIVE_INFINITY]));
      const next = nextFill(distances, [...fills.keys()], height, state.selected);
      if (!next) { settled = state; return; }
      if (next.drop) drop(fills.get(next.drop)!);
      const flood = byId.get(next.build)!;
      build(flood, alphaOf(flood, state));
    },
    onScreen: () => onScreen().map((f) => f.flood),
    report: () => ({
      built: [...fills.values()].filter((f) => f !== building).map((f) => f.flood.id),
      building: [...fills.values()].filter((f) => !f.primitive.ready).map((f) => f.flood.id),
      filled: onScreen().map((f) => f.flood.id),
    }),
    stop() {
      for (const fill of [...fills.values()]) drop(fill);
    },
  };
}
