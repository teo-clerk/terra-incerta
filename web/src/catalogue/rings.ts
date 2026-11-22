// The catalogue's orbit rings (ring.ts) on the globe: the selected object's ring, and, seen from far, the rings of the
// classes above low orbit (navigation's planes, the geostationary belt). Each set is one Primitive in the inertial
// frame, turned each drawn frame by its model matrix (a Primitive only moves its bounding spheres for that; a
// PolylineCollection would rebuild its vertices), so the Earth's turning costs no recomputation. Low orbits get no
// class rings: hundreds tangle over the poles and their planes drift by degrees a day (docs/plans/2026-11-fusion-phase3.md,
// stage 3).

import { ArcType, Cartesian3, Color, ColorGeometryInstanceAttribute, GeometryInstance, JulianDate, Matrix3, Matrix4, PolylineGeometry, SimplePolylineGeometry } from "@cesium/core";
import { PerInstanceColorAppearance, PolylineColorAppearance, Primitive, type CesiumWidget } from "@cesium/engine";
import { gstime } from "satellite.js";
import { CATALOGUE_INK, INK } from "../globe/ink";
import { governorOf } from "../globe/renderGovernor";
import type { CatalogueObject } from "./decode";
import { orbitRing, ringAngle, type OrbitRing } from "./ring";
import { inkAt, type CatalogueKey } from "./tally";

/** A selected ring is made again after this much clock time: drag and the perigee's drift, not the node's (turned). */
const RING_FRESH_MS = 3_600_000;
/** A class's rings are made again after a day of clock time (a GPS plane's node drifts 0.04° a day). */
const CLASS_RINGS_FRESH_MS = 86_400_000;
/** However fast the clock runs, a selected ring is made at most this often in wall time, class rings at most… */
const RING_MIN_WALL_MS = 500;
/** …this often (some 700 orbits, then the workers). */
const CLASS_RINGS_MIN_WALL_MS = 10_000;
/** Class rings are drawn from farther than this from the Earth's centre: nearer, the shells surround the camera. */
export const CLASS_RINGS_FROM_M = 60_000_000;
/** The classes with rings from far. */
export const RING_CLASSES: readonly CatalogueKey[] = ["navigation", "geostationary"];
/** Seen from beyond 60,000 km a 4° chord of a navigation orbit lies 16 km inside it, under a pixel. */
const CLASS_RING_POINTS = 90;
/** Idle work per slice while class rings are made, ms. */
const SLICE_MS = 6;
const SELECTED_INK = Color.fromCssColorString(INK.label).withAlpha(0.55);
/** A class's rings' ink: the geostationary belt's 500-odd rings lie almost on one another, so each is fainter. */
const CLASS_RING_ALPHA: Partial<Record<CatalogueKey, number>> = { navigation: 0.3, geostationary: 0.14 };

export interface RingStats {
  /** The selected object's ring is drawn. */
  ring: boolean;
  /** Class rings drawn this frame (0 when near or none shown). */
  classRings: number;
}

export interface RingLayer {
  select: (o: CatalogueObject | null) => void;
  setShown: (keys: ReadonlySet<CatalogueKey>) => void;
  stats: () => RingStats;
  stop: () => void;
}

/** The ring's points, closed (the first again at the end). */
function positionsOf(ring: OrbitRing): Cartesian3[] {
  const out: Cartesian3[] = [];
  for (let k = 0; k < ring.positions.length; k += 3) out.push(new Cartesian3(ring.positions[k], ring.positions[k + 1], ring.positions[k + 2]));
  out.push(Cartesian3.clone(out[0]));
  return out;
}

const turnAbout = (angle: number, scratch: Matrix3, out: Matrix4) =>
  Matrix4.fromRotationTranslation(Matrix3.fromRotationZ(angle, scratch), Cartesian3.ZERO, out);

/** The selected ring: a 1.5 px line, made at once (one orbit, a few hundred points). */
function selectedPrimitive(ring: OrbitRing): Primitive {
  return new Primitive({
    geometryInstances: new GeometryInstance({
      geometry: new PolylineGeometry({ positions: positionsOf(ring), width: 1.5, arcType: ArcType.NONE, vertexFormat: PolylineColorAppearance.VERTEX_FORMAT }),
      attributes: { color: ColorGeometryInstanceAttribute.fromColor(SELECTED_INK) },
    }),
    appearance: new PolylineColorAppearance({ translucent: true }),
    asynchronous: false,
    allowPicking: false,
  });
}

/** One class's rings: 1 px lines in its ink, built in Cesium's workers (up to some 500 orbits). */
function classPrimitive(cls: CatalogueKey, rings: OrbitRing[]): Primitive {
  const ink = ColorGeometryInstanceAttribute.fromColor(Color.fromCssColorString(CATALOGUE_INK[cls]).withAlpha(CLASS_RING_ALPHA[cls] ?? 0.2));
  return new Primitive({
    geometryInstances: rings.map((ring) => new GeometryInstance({
      geometry: new SimplePolylineGeometry({ positions: positionsOf(ring), arcType: ArcType.NONE }),
      attributes: { color: ink },
    })),
    appearance: new PerInstanceColorAppearance({ flat: true, translucent: true }),
    allowPicking: false,
  });
}

/** ``owner`` names the hold the rings keep on the render governor while their geometry is being built. */
export function addRings(viewer: CesiumWidget, objects: readonly CatalogueObject[], owner: string): RingLayer {
  const { scene, clock, camera } = viewer;
  const turn = new Matrix3();
  let selected: CatalogueObject | null = null;
  let ring: OrbitRing | null = null;
  let selectedLine: Primitive | null = null;
  /** The last attempt at a selected ring (clock and wall time), kept when SGP4 failed so it is not tried every frame. */
  let tried: { atMs: number; wallMs: number } | null = null;
  let keys: ReadonlySet<CatalogueKey> = new Set();
  /** Each ringed class's rings, and how many: those drawn, and newer ones the workers are building, which replace them
   * only once all are ready (so the rings never blink out while they are made again). */
  let classLines: { cls: CatalogueKey; lines: Primitive; count: number }[] = [];
  let nextLines: typeof classLines | null = null;
  let classMadeAt = Number.NaN;
  let classMadeWallMs = Number.NEGATIVE_INFINITY;
  let making = false;
  let holding = false;
  let stopped = false;
  let counts: RingStats = { ring: false, classRings: 0 };

  const wake = () => governorOf(viewer)?.wake();
  const wantsClassRings = () => RING_CLASSES.some((k) => keys.has(k));
  function hold(on: boolean): void {
    const governor = governorOf(viewer);
    if (on === holding || !governor) return;
    holding = on;
    governor.hold(owner, on);
  }
  function drop(p: Primitive | null): null {
    if (p && !viewer.isDestroyed()) scene.primitives.remove(p);
    return null;
  }

  function placeSelected(t: number, gmst: number): boolean {
    if (!selected?.satrec || !inkAt(selected, t).draw) { if (selectedLine) selectedLine.show = false; return false; }
    const wall = performance.now();
    const stale = !tried || Math.abs(t - tried.atMs) > RING_FRESH_MS;
    if (stale && (!tried || wall - tried.wallMs > RING_MIN_WALL_MS)) {
      tried = { atMs: t, wallMs: wall };
      const made = orbitRing(selected.satrec, t);
      // A failed attempt keeps the last ring, if any, until the next try.
      if (made) {
        selectedLine = drop(selectedLine);
        ring = made;
        selectedLine = scene.primitives.add(selectedPrimitive(ring)) as Primitive;
      }
    }
    if (!ring || !selectedLine) return false;
    selectedLine.show = true;
    selectedLine.modelMatrix = turnAbout(ringAngle(ring, t, gmst), turn, selectedLine.modelMatrix);
    return true;
  }

  /** The class rings' orbits, made in idle slices, then handed to the workers as one primitive. All are made for one
   * time, and the node's drift over the day they are kept (0.04° for a GPS plane) is not turned. */
  function makeClassRings(t: number): void {
    making = true;
    const wanted = objects.filter((o) => o.cls !== null && RING_CLASSES.includes(o.cls) && o.satrec && inkAt(o, t).draw);
    const made = new Map<CatalogueKey, OrbitRing[]>();
    let next = 0;
    const slice = () => {
      if (stopped) return;
      const start = performance.now();
      while (next < wanted.length && performance.now() - start < SLICE_MS) {
        const o = wanted[next++];
        const r = orbitRing(o.satrec!, t, CLASS_RING_POINTS);
        if (!r) continue;
        const list = made.get(o.cls!);
        if (list) list.push(r); else made.set(o.cls!, [r]);
      }
      if (next < wanted.length) { setTimeout(slice, 0); return; }
      nextLines?.forEach((c) => drop(c.lines));
      nextLines = [...made].map(([cls, rings]) => {
        const lines = scene.primitives.add(classPrimitive(cls, rings)) as Primitive;
        lines.show = false;
        return { cls, lines, count: rings.length };
      });
      classMadeAt = t;
      making = false;
      wake();
    };
    slice();
  }

  /** Whether rings are still being made or built: the workers build a class's geometry, hidden or not, over the
   * next frames, which must be drawn for it to arrive. */
  function placeClassRings(t: number, gmst: number): { drawn: number; busy: boolean } {
    const wall = performance.now();
    const stale = !(Math.abs(t - classMadeAt) <= CLASS_RINGS_FRESH_MS);
    if (wantsClassRings() && !making && !nextLines && stale && wall - classMadeWallMs > CLASS_RINGS_MIN_WALL_MS) {
      classMadeWallMs = wall;
      makeClassRings(t);
    }
    if (nextLines?.every((c) => c.lines.ready)) {
      classLines.forEach((c) => drop(c.lines));
      classLines = nextLines;
      nextLines = null;
    }
    const far = Cartesian3.magnitude(camera.positionWC) > CLASS_RINGS_FROM_M;
    let drawn = 0;
    for (const { cls, lines, count } of classLines) {
      lines.show = far && keys.has(cls);
      if (!lines.show) continue;
      lines.modelMatrix = turnAbout(-gmst, turn, lines.modelMatrix);
      drawn += count;
    }
    return { drawn, busy: making || nextLines !== null };
  }

  const stopFrames = scene.preRender.addEventListener(() => {
    if (!selected && !wantsClassRings() && !holding) { counts = { ring: false, classRings: 0 }; return; }
    const date = JulianDate.toDate(clock.currentTime);
    const t = date.getTime();
    const gmst = gstime(date);
    const classes = placeClassRings(t, gmst);
    counts = { ring: placeSelected(t, gmst), classRings: classes.drawn };
    hold(classes.busy && wantsClassRings());
  });

  return {
    select: (o) => {
      if (o === selected) return;
      selected = o;
      ring = null;
      tried = null;
      selectedLine = drop(selectedLine);
      counts = { ...counts, ring: false };
      wake();
    },
    setShown: (next) => {
      keys = new Set(next);
      if (!wantsClassRings()) { classLines.forEach((c) => { c.lines.show = false; }); counts = { ...counts, classRings: 0 }; }
      wake();
    },
    stats: () => counts,
    stop: () => {
      stopped = true;
      stopFrames();
      hold(false);
      selectedLine = drop(selectedLine);
      [...classLines, ...(nextLines ?? [])].forEach((c) => drop(c.lines));
      classLines = [];
      nextLines = null;
    },
  };
}
