// The wind drawn over the globe (fusion phase 5, stage 3): a canvas laid over Cesium's, drawn after each of its frames.
// Moving: particles carried by the blended forecast, their trails kept on the ground, so the globe's render governor
// holds frames while they move (the wind is on, the clock is inside the forecast, the page is seen, and motion is not
// reduced). Still: streamlines baked from the same field, drawn again only when the view or the time changes, holding
// nothing. Outside the forecast nothing is drawn and the plate says so.
// Idea from God's Eye View: src/layers/wind/rendering.js (wind as particles over the globe). The code is new.

import { Cartesian2, Cartesian3, Cartographic, Credit, Ellipsoid, Math as CesiumMath, Matrix4, type CesiumWidget } from "@cesium/engine";
import { governorOf } from "../globe/renderGovernor";
import { blendField } from "./field";
import type { WindField, WindSteps } from "./model";
import { makeBuckets, makePool, PARTICLE_CAP, particleCount, segments, SPEED_EDGES, stepPool, TRAIL, windSeconds } from "./particles";
import { project, screenView, toEcef, type ScreenView } from "./project";
import { bakeWindStreamlines, WIND_PATH_LIMIT, type Bounds } from "./streamlines";

export type WindForm = "particles" | "still";

export interface WindLayer {
  /** The clock's time (ms). */
  setTime: (ms: number) => void;
  setForm: (form: WindForm) => void;
  stop: () => void;
}

// Cesium renders a credit as HTML: this stays a constant, and nothing read from the file is ever put into it.
export const WIND_CREDIT_HTML = "Wind: contains modified NOAA GFS data (rounded to 0.1 m/s)";
const OWNER = "wind";
/** Ink of each speed (calm to fast), then how a trail fades from its newest segment back. */
const SPEED_ALPHA = [0.42, 0.68, 0.95] as const;
const STILL_ALPHA = [0.3, 0.5, 0.75] as const;
/** Lines one canvas pixel wide on a canvas at CSS pixels: Skia strokes them as hairlines, several times faster than
 * any wider line (the frame gate, stage 3: 1.9 device-pixel lines halved the frame rate at 17,000 segments), and the
 * compositor scales them to the screen. */
const LINE_PX = 1;
const CANVAS_DENSITY = 1;
/** A frame after a long gap (a hidden tab, a stall) moves the particles no further than this. */
const MAX_DT_MS = 100;
/** Still lines are baked again at most this often while the clock runs fast. */
const STILL_REBAKE_MS = 500;
/** The still lines are baked again when the clock moves into another quarter hour of forecast time: the steps are
 * three hours apart, so a quarter hour moves the blend by a twelfth, and a clock playing at 1x does not re-bake at
 * each of its samples. */
const STILL_GRAIN_MS = 15 * 60_000;
/** A view this many degrees across or wider bakes over the whole globe. */
const WHOLE_GLOBE_DEG = 120;
const STATS_EVERY_MS = 500;

interface StillPath { xyz: Float64Array; ink: number }

const scratchMatrix = new Matrix4();
const scratchPixel = new Cartesian2();
const scratchHit = new Cartesian3();
const scratchCarto = new Cartographic();

function inkOf(speed: number): number {
  let b = 0;
  while (b < SPEED_EDGES.length && speed >= SPEED_EDGES[b]) b++;
  return b;
}

/** The view's rectangle in degrees, or null when it spans most of the globe. */
function viewBounds(viewer: CesiumWidget): Bounds | null {
  const r = viewer.camera.computeViewRectangle(Ellipsoid.WGS84);
  if (!r) return null;
  const west = CesiumMath.toDegrees(r.west), south = CesiumMath.toDegrees(r.south), north = CesiumMath.toDegrees(r.north);
  let east = CesiumMath.toDegrees(r.east);
  if (east < west) east += 360;
  return east - west >= WHOLE_GLOBE_DEG ? null : { west, east, south, north };
}

function bakeStill(field: WindField, count: number, bounds: Bounds | null): StillPath[] {
  return bakeWindStreamlines(field, { count: Math.min(WIND_PATH_LIMIT, count), bounds }).map((p) => {
    const xyz = new Float64Array(p.coordinates.length * 3);
    p.coordinates.forEach(([lon, lat], k) => toEcef(lon, lat, xyz, k * 3));
    return { xyz, ink: inkOf(p.speed) };
  });
}

/** What the layer reads of the page, given by the tests in place of the browser's. */
export interface WindEnv {
  doc: Pick<Document, "createElement" | "addEventListener" | "removeEventListener" | "visibilityState">;
  dpr: () => number;
  now: () => number;
  /** The end-to-end tests (navigator.webdriver) may ask where a point is drawn. */
  probe: boolean;
}

const browserEnv = (): WindEnv => ({ doc: document, dpr: () => window.devicePixelRatio || 1, now: () => performance.now(), probe: navigator.webdriver });

export function addWind(viewer: CesiumWidget, steps: WindSteps, env: WindEnv = browserEnv()): WindLayer {
  const { scene, camera } = viewer;
  const { doc } = env;
  const canvas = doc.createElement("canvas");
  canvas.className = "wind-canvas";
  canvas.setAttribute("aria-hidden", "true");
  canvas.dataset.form = "none";
  viewer.container.appendChild(canvas);
  const context = canvas.getContext("2d");
  const credit = new Credit(WIND_CREDIT_HTML, false);
  viewer.creditDisplay.addStaticCredit(credit);

  const pool = makePool(PARTICLE_CAP);
  const buckets = makeBuckets(PARTICLE_CAP);
  const scratch = { u: new Float32Array(steps[0].field.u.length), v: new Float32Array(steps[0].field.u.length) };
  const point = new Float64Array(2);
  let form: WindForm = "particles";
  let timeMs = Number.NaN;
  let field: WindField | null = null;
  let still: StillPath[] | null = null;
  let stillDue = true;
  let lastBakeMs = -Infinity;
  let lastFrameMs = env.now();
  let lastStatsMs = 0;
  let lastView: ScreenView | null = null;
  let lastMatrix: ArrayLike<number> = new Float64Array(16);
  let dpr = 1;
  let cleared = true;
  let holding = false;
  let stopped = false;

  const governor = () => governorOf(viewer);
  const hold = () => {
    const on = !stopped && context !== null && form === "particles" && field !== null && doc.visibilityState === "visible";
    if (on === holding) return;
    holding = on;
    governor()?.hold(OWNER, on);
  };

  /** The canvas at CSS pixels (or fewer, for a page zoomed out); true if it was resized (and so cleared). */
  function fit(): boolean {
    const d = Math.min(CANVAS_DENSITY, env.dpr());
    const w = Math.round(canvas.clientWidth * d), h = Math.round(canvas.clientHeight * d);
    if (canvas.width === w && canvas.height === h && d === dpr) return false;
    canvas.width = w;
    canvas.height = h;
    dpr = d;
    return true;
  }

  function viewNow(): ScreenView {
    Matrix4.multiply(camera.frustum.projectionMatrix, camera.viewMatrix, scratchMatrix);
    return screenView(Matrix4.toArray(scratchMatrix), camera.positionWC, canvas.width, canvas.height);
  }

  const fovy = () => ("fovy" in camera.frustum && typeof camera.frustum.fovy === "number" ? camera.frustum.fovy : Math.PI / 3);

  function spawn(out: Float64Array): boolean {
    scratchPixel.x = Math.random() * canvas.clientWidth;
    scratchPixel.y = Math.random() * canvas.clientHeight;
    if (!camera.pickEllipsoid(scratchPixel, Ellipsoid.WGS84, scratchHit)) return false;
    Ellipsoid.WGS84.cartesianToCartographic(scratchHit, scratchCarto);
    out[0] = CesiumMath.toDegrees(scratchCarto.longitude);
    out[1] = CesiumMath.toDegrees(scratchCarto.latitude);
    return true;
  }

  function clear(): void {
    if (cleared || !context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    cleared = true;
  }

  function stats(now: number, drawn: number): void {
    if (now - lastStatsMs < STATS_EVERY_MS) return;
    lastStatsMs = now;
    canvas.dataset.drawn = String(drawn);
  }

  function drawParticles(f: WindField, now: number, view: ScreenView): void {
    if (!context) return;
    const dt = Math.min(MAX_DT_MS, Math.max(0, now - lastFrameMs));
    const metresPerPixel = (2 * camera.positionCartographic.height * Math.tan(fovy() / 2)) / Math.max(1, canvas.clientHeight);
    pool.active = particleCount(canvas.clientWidth, canvas.clientHeight, Cartesian3.magnitude(camera.positionWC), fovy());
    stepPool(pool, f, windSeconds(metresPerPixel, dt), dt, spawn, Math.random);
    const drawn = segments(pool, view, buckets, 120 * dpr);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.lineWidth = LINE_PX;
    for (let b = 0; b < buckets.count.length; b++) {
      const n = buckets.count[b];
      if (n === 0) continue;
      const ink = Math.floor(b / (TRAIL - 1)), age = b % (TRAIL - 1);
      context.strokeStyle = `rgba(255, 255, 255, ${(SPEED_ALPHA[ink] * (1 - age / (TRAIL - 1))).toFixed(3)})`;
      const c = buckets.coords[b];
      context.beginPath();
      for (let k = 0; k < n * 4; k += 4) { context.moveTo(c[k], c[k + 1]); context.lineTo(c[k + 2], c[k + 3]); }
      context.stroke();
    }
    cleared = false;
    stats(now, drawn);
  }

  function drawStill(f: WindField, now: number, view: ScreenView, moved: boolean): void {
    if (!context) return;
    if (stillDue && now - lastBakeMs >= STILL_REBAKE_MS) {
      still = bakeStill(f, particleCount(canvas.clientWidth, canvas.clientHeight, Cartesian3.magnitude(camera.positionWC), fovy()),
        viewBounds(viewer));
      stillDue = false;
      lastBakeMs = now;
    } else if (!moved && still) return;
    if (!still) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.lineWidth = LINE_PX;
    let drawn = 0;
    for (let ink = 0; ink < STILL_ALPHA.length; ink++) {
      context.strokeStyle = `rgba(255, 255, 255, ${STILL_ALPHA[ink]})`;
      context.beginPath();
      for (const p of still) {
        if (p.ink !== ink) continue;
        let open = false;
        for (let k = 0; k < p.xyz.length; k += 3) {
          if (!project(view, p.xyz[k], p.xyz[k + 1], p.xyz[k + 2], point)) { open = false; continue; }
          if (open) { context.lineTo(point[0], point[1]); drawn++; } else context.moveTo(point[0], point[1]);
          open = true;
        }
      }
      context.stroke();
    }
    cleared = false;
    lastStatsMs = 0;
    stats(now, drawn);
  }

  function frame(): void {
    if (stopped) return;
    const now = env.now();
    const resized = fit();
    // A resized canvas shows ground the still lines were not baked for.
    if (resized) stillDue = true;
    if (!field) {
      clear();
      canvas.dataset.form = "none";
      lastFrameMs = now;
      return;
    }
    const view = viewNow();
    const moved = resized || view.m.some((x, i) => x !== lastMatrix[i]);
    lastMatrix = view.m;
    lastView = view;
    canvas.dataset.form = form;
    if (form === "particles") drawParticles(field, now, view);
    else drawStill(field, now, view, moved);
    lastFrameMs = now;
  }

  const onVisibility = () => hold();
  const onMoveEnd = () => { if (form === "still") { stillDue = true; governor()?.wake(); } };
  const removers = [scene.postRender.addEventListener(frame), camera.moveEnd.addEventListener(onMoveEnd)];
  doc.addEventListener("visibilitychange", onVisibility);

  // For the end-to-end tests only (navigator.webdriver): where the wind's projection puts a point, in page pixels.
  if (env.probe) {
    Object.assign(canvas, {
      windProbe: (lon: number, lat: number): { x: number; y: number } | null => {
        if (!lastView) return null;
        const xyz = new Float64Array(3);
        toEcef(lon, lat, xyz);
        if (!project(lastView, xyz[0], xyz[1], xyz[2], point)) return null;
        const r = canvas.getBoundingClientRect();
        return { x: r.left + point[0] / dpr, y: r.top + point[1] / dpr };
      },
    });
  }

  return {
    setTime: (ms) => {
      if (stopped || ms === timeMs) return;
      const grainMoved = Math.floor(ms / STILL_GRAIN_MS) !== Math.floor(timeMs / STILL_GRAIN_MS);
      timeMs = ms;
      field = blendField(steps, ms, scratch);
      if (grainMoved) stillDue = true;
      if (!field) pool.len.fill(0);
      hold();
      governor()?.wake();
    },
    setForm: (next) => {
      if (stopped || next === form) return;
      form = next;
      stillDue = true;
      pool.len.fill(0);
      hold();
      governor()?.wake();
    },
    stop: () => {
      stopped = true;
      hold();
      removers.forEach((r) => r());
      doc.removeEventListener("visibilitychange", onVisibility);
      if (!viewer.isDestroyed()) viewer.creditDisplay.removeStaticCredit(credit);
      canvas.remove();
      governor()?.wake();
    },
  };
}
