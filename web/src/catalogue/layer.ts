// One catalogue file on the globe: a PointPrimitiveCollection, a point per object, coloured by class and faded by its
// elements' age at the clock's time (uncertainty/ink.ts). Each drawn frame samples SGP4 for the objects that are due,
// within a share of the frame shared by every catalogue file (resample.ts), and reckons the rest from their samples
// (motion.ts). The render governor does not watch primitives, so the layer wakes it when it is made, when its classes
// or selection change, and holds it awake while shown objects still wait for a sample.

import { Cartesian2, Cartesian3, Color, Ellipsoid, EllipsoidalOccluder, JulianDate, Ray } from "@cesium/core";
import { PerspectiveFrustum, PointPrimitiveCollection, SceneTransforms, type CesiumWidget, type PointPrimitive, type Scene } from "@cesium/engine";
import { gstime } from "satellite.js";
import { CATALOGUE_INK, INK } from "../globe/ink";
import { governorOf } from "../globe/renderGovernor";
import type { ScreenPoint } from "../globe/picking";
import type { CatalogueObject, FeedName } from "./decode";
import { ORBIT_SAMPLE_LENGTH, reckonEarthFixed, sampleOrbitInto, type Xyz } from "./motion";
import { Resampler } from "./resample";
import { addRings, type RingStats } from "./rings";
import { inkAt, type CatalogueKey } from "./tally";

/** Milliseconds of each drawn frame that SGP4 may take, shared by every catalogue file. */
const FRAME_BUDGET_MS = 3;
/** The clock is read for the budget every this many samples (a sample takes about a microsecond). */
const BUDGET_CHECK_EVERY = 16;
/** Faded inks are set in steps of this, so a slow fade does not recolour every point each frame. */
const ALPHA_STEP = 0.05;
const POINT_PX: Record<FeedName, number> = { catalogue: 4, starlink: 3 };
const SELECTED_PX = 9;
const OUTLINE = Color.fromCssColorString(INK.halo).withAlpha(0.7);
const SELECTED_OUTLINE = Color.fromCssColorString(INK.label);
/** A pixel at the canvas's centre is the widest; the cone round the pointer is this much wider again. */
const CONE_SLACK = 1.5;
/** At most this many catalogue objects are offered under the pointer. */
export const MAX_NEAR = 8;

export interface CatalogueHit extends ScreenPoint {
  /** Distance from the pointer, px. */
  d: number;
}

export interface CatalogueStats extends RingStats {
  objects: number;
  /** Shown classes, young enough at the clock's time. */
  wanted: number;
  drawn: number;
  /** Wanted but waiting for a sample to be drawn from. */
  behind: number;
  /** The longest time the layer's own work took in one frame since the last read, ms (for the frame gate). */
  peakMs: number;
  /** Points given a new ink since the last read: a fade moves a step in about a day of clock time, never each frame. */
  recoloured: number;
}

export interface CatalogueLayer {
  readonly feed: FeedName;
  setShown: (keys: ReadonlySet<CatalogueKey>) => void;
  select: (norad: number | null) => void;
  /** Leaves one object's point out (a followed station, whose model is drawn where SGP4 puts it: the point, reckoned
   * between samples, would sit beside it), or none. */
  stepAside: (norad: number | null) => void;
  /** Drawn objects within ``radius`` of a window point, nearest first, at most MAX_NEAR. */
  near: (x: number, y: number, radius: number) => CatalogueHit[];
  /** Every drawn object on the near side, projected: for the tests. */
  screenPoints: () => ScreenPoint[];
  stats: () => CatalogueStats;
  stop: () => void;
}

/** Each globe's SGP4 time this frame, shared by every catalogue file drawn in it: set to zero by a listener added
 * before the first layer's own, so it runs first in every drawn frame. */
const ledgers = new WeakMap<Scene, { spentMs: number }>();

function ledgerOf(scene: Scene): { spentMs: number } {
  const known = ledgers.get(scene);
  if (known) return known;
  const ledger = { spentMs: 0 };
  scene.preRender.addEventListener(() => { ledger.spentMs = 0; });
  ledgers.set(scene, ledger);
  return ledger;
}

export const objectId = (feed: FeedName, norad: number): string => `obj-${feed}-${norad}`;

export function addCatalogue(viewer: CesiumWidget, objects: readonly CatalogueObject[], feed: FeedName): CatalogueLayer {
  const { scene, clock } = viewer;
  const n = objects.length;
  const collection = scene.primitives.add(new PointPrimitiveCollection()) as PointPrimitiveCollection;
  const base = objects.map((o) => Color.fromCssColorString(o.cls ? CATALOGUE_INK[o.cls] : INK.idle));
  const points: PointPrimitive[] = objects.map((_, i) => collection.add({
    position: Cartesian3.ZERO, pixelSize: POINT_PX[feed], color: base[i], outlineColor: OUTLINE, outlineWidth: 1, show: false,
  }));
  // Every object's sample in one buffer: thousands are made a frame, and none allocates.
  const samples = new Float64Array(n * ORBIT_SAMPLE_LENGTH);
  const resampler = new Resampler(n, (i, atMs) => {
    const rec = objects[i].satrec;
    return rec !== null && sampleOrbitInto(rec, atMs, samples, i * ORBIT_SAMPLE_LENGTH);
  });
  const young = new Uint8Array(n);
  // Each point's ink as a whole number of ALPHA_STEPs: compared as integers, so an unchanged fade sets nothing.
  const alphaStep = new Int8Array(n).fill(-1);
  const index = new Map(objects.map((o, i) => [o.norad, i]));
  let keys: ReadonlySet<CatalogueKey> = new Set();
  let selected = -1;
  let aside = -1;
  let lastMs = Number.NaN;
  const lastTime = new JulianDate(0, 0);
  let dirty = true;
  let counts = { objects: n, wanted: 0, drawn: 0, behind: 0 };
  let peakMs = 0;
  let recoloured = 0;
  let holding = false;
  const owner = `catalogue-${feed}`;
  const ledger = ledgerOf(scene);
  const rings = addRings(viewer, objects, `catalogue-rings-${feed}`);
  const at: Xyz = { x: 0, y: 0, z: 0 };
  const scratch = new Cartesian3();

  const wanted = (i: number) => young[i] === 1 && (i === selected || (objects[i].cls !== null && keys.has(objects[i].cls!)));

  function judgeAges(atMs: number): void {
    for (let i = 0; i < n; i++) {
      const ink = inkAt(objects[i], atMs);
      young[i] = ink.draw ? 1 : 0;
      const step = Math.round(ink.alpha / ALPHA_STEP);
      if (ink.draw && step !== alphaStep[i]) {
        alphaStep[i] = step;
        points[i].color = base[i].withAlpha(step * ALPHA_STEP);
        recoloured++;
      }
    }
  }

  function hold(on: boolean): void {
    const governor = governorOf(viewer);
    if (on === holding || !governor) return;
    holding = on;
    governor.hold(owner, on);
  }

  function frame(): void {
    const began = performance.now();
    work();
    peakMs = Math.max(peakMs, performance.now() - began);
  }

  function work(): void {
    // Nothing is due and nothing moves while the clock stands still and nothing was changed (a paused clock under a
    // moving camera): no walk over the objects.
    if (!dirty && JulianDate.equals(clock.currentTime, lastTime)) return;
    JulianDate.clone(clock.currentTime, lastTime);
    const date = JulianDate.toDate(clock.currentTime);
    const t = date.getTime();
    // Judged at the exact time, as the card judges it (a few microseconds for the catalogue).
    if (t !== lastMs || dirty) judgeAges(t);
    const start = performance.now();
    let calls = 0;
    resampler.run(t, wanted, () => ++calls % BUDGET_CHECK_EVERY === 0 && ledger.spentMs + performance.now() - start > FRAME_BUDGET_MS);
    ledger.spentMs += performance.now() - start;
    if (calls > 0) dirty = true;
    if (!dirty && t === lastMs) return;
    const gmst = gstime(date);
    let want = 0, drawn = 0, behind = 0;
    for (let i = 0; i < n; i++) {
      const w = wanted(i);
      const show = w && i !== aside && resampler.placeable(i, t);
      if (w) { want++; if (resampler.behind(i, t)) behind++; }
      if (show) {
        reckonEarthFixed(samples, t, gmst, at, i * ORBIT_SAMPLE_LENGTH);
        scratch.x = at.x; scratch.y = at.y; scratch.z = at.z;
        points[i].position = scratch;
        drawn++;
      }
      if (points[i].show !== show) points[i].show = show;
    }
    counts = { objects: n, wanted: want, drawn, behind };
    lastMs = t;
    // Objects still waiting for a sample keep the next frames working, even with the clock paused.
    dirty = behind > 0;
    hold(behind > 0);
  }

  const stopFrames = scene.preRender.addEventListener(frame);
  const wake = () => { dirty = true; governorOf(viewer)?.wake(); };
  wake();

  function project(i: number, occluder: EllipsoidalOccluder, out: Cartesian2): Cartesian2 | undefined {
    const p = points[i].position;
    return occluder.isPointVisible(p) ? SceneTransforms.worldToWindowCoordinates(scene, p, out) : undefined;
  }

  const ray = new Ray();
  const toPoint = new Cartesian3();
  const win = new Cartesian2();
  return {
    feed,
    setShown: (next) => { keys = new Set(next); rings.setShown(keys); wake(); },
    select: (norad) => {
      const i = norad === null ? -1 : index.get(norad) ?? -1;
      if (i === selected) return;
      if (selected >= 0) { points[selected].pixelSize = POINT_PX[feed]; points[selected].outlineColor = OUTLINE; points[selected].outlineWidth = 1; }
      selected = i;
      if (i >= 0) { points[i].pixelSize = SELECTED_PX; points[i].outlineColor = SELECTED_OUTLINE; points[i].outlineWidth = 2; }
      rings.select(i >= 0 ? objects[i] : null);
      wake();
    },
    stepAside: (norad) => {
      aside = norad === null ? -1 : index.get(norad) ?? -1;
      dirty = true;
      wake();
    },
    near: (x, y, radius) => {
      const camera = viewer.camera;
      if (!camera.getPickRay(new Cartesian2(x, y), ray)) return [];
      const fovy = camera.frustum instanceof PerspectiveFrustum && camera.frustum.fovy !== undefined ? camera.frustum.fovy : Math.PI / 3;
      const pixel = (2 * Math.tan(fovy / 2)) / Math.max(1, scene.canvas.clientHeight);
      const cosLimit = Math.cos(Math.min(Math.PI / 2, Math.atan(radius * pixel * CONE_SLACK)));
      const occluder = new EllipsoidalOccluder(Ellipsoid.WGS84, camera.positionWC);
      const hits: CatalogueHit[] = [];
      for (let i = 0; i < n; i++) {
        if (!points[i].show) continue;
        // A cheap cone test first, so a pointer move projects only the points near it.
        Cartesian3.subtract(points[i].position, ray.origin, toPoint);
        const distance = Cartesian3.magnitude(toPoint);
        if (Cartesian3.dot(toPoint, ray.direction) < cosLimit * distance) continue;
        const w = project(i, occluder, win);
        const d = w ? Math.hypot(w.x - x, w.y - y) : Number.POSITIVE_INFINITY;
        if (w && d <= radius) hits.push({ id: objectId(feed, objects[i].norad), kind: "object", label: objects[i].name, x: w.x, y: w.y, d });
      }
      return hits.sort((a, b) => a.d - b.d || a.label.localeCompare(b.label)).slice(0, MAX_NEAR);
    },
    screenPoints: () => {
      const occluder = new EllipsoidalOccluder(Ellipsoid.WGS84, viewer.camera.positionWC);
      return objects.flatMap((o, i) => {
        const w = points[i].show ? project(i, occluder, new Cartesian2()) : undefined;
        return w ? [{ id: objectId(feed, o.norad), kind: "object" as const, label: o.name, x: w.x, y: w.y }] : [];
      });
    },
    stats: () => { const s = { ...counts, ...rings.stats(), peakMs, recoloured }; peakMs = 0; recoloured = 0; return s; },
    stop: () => {
      stopFrames();
      rings.stop();
      hold(false);
      if (!viewer.isDestroyed()) scene.primitives.remove(collection);
    },
  };
}
