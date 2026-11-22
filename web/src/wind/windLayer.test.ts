import { Cartesian3, Math as CesiumMath, Matrix4, type CesiumWidget } from "@cesium/engine";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WindField, WindSteps } from "./model";
import { WGS84_A } from "./project";

const governor = { hold: vi.fn(), wake: vi.fn(), stop: vi.fn() };
vi.mock("../globe/renderGovernor", () => ({ governorOf: () => governor }));
const bake = vi.hoisted(() => ({ calls: 0 }));
vi.mock("./streamlines", async (original) => {
  const real = await original<typeof import("./streamlines")>();
  return { ...real, bakeWindStreamlines: (...a: Parameters<typeof real.bakeWindStreamlines>) => { bake.calls++; return real.bakeWindStreamlines(...a); } };
});
const { addWind } = await import("./windLayer");

const H = 3_600_000;
const N = 360 * 181;
const east: WindField = { u: new Float32Array(N).fill(10), v: new Float32Array(N), nx: 360, ny: 181, lo1: 0, la1: 90, dx: 1, dy: 1 };
const STEPS: WindSteps = [{ validMs: 0, field: east }, { validMs: 3 * H, field: east }];

function event() {
  const listeners = new Set<() => void>();
  return { listeners, addEventListener: (f: () => void) => { listeners.add(f); return () => listeners.delete(f); }, raise: () => listeners.forEach((f) => f()) };
}

function fakes() {
  const strokes = { n: 0 };
  const context = { clearRect: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: () => { strokes.n++; }, lineWidth: 1, strokeStyle: "" };
  const canvas = {
    className: "", dataset: {} as Record<string, string>, width: 0, height: 0, clientWidth: 800, clientHeight: 600,
    setAttribute: vi.fn(), getContext: () => context, remove: vi.fn(), getBoundingClientRect: () => ({ left: 0, top: 0 }),
  };
  const docListeners = new Map<string, () => void>();
  const doc = {
    visibilityState: "visible" as DocumentVisibilityState,
    createElement: () => canvas,
    addEventListener: (t: string, f: () => void) => docListeners.set(t, f),
    removeEventListener: (t: string) => docListeners.delete(t),
  };
  const position = new Cartesian3(3 * WGS84_A, 0, 0), direction = new Cartesian3(-1, 0, 0), up = new Cartesian3(0, 0, 1);
  const camera = {
    moveEnd: event(), positionWC: position, positionCartographic: { height: 2 * WGS84_A },
    viewMatrix: Matrix4.computeView(position, direction, up, Cartesian3.cross(direction, up, new Cartesian3()), new Matrix4()),
    frustum: { fovy: CesiumMath.toRadians(40), projectionMatrix: Matrix4.computePerspectiveFieldOfView(CesiumMath.toRadians(40), 800 / 600, 1, 1e9, new Matrix4()) },
    pickEllipsoid: (_p: unknown, _e: unknown, out: ReturnType<typeof Cartesian3.fromDegrees>) => Cartesian3.fromDegrees(Math.random() * 40 - 20, Math.random() * 40 - 20, 0, undefined, out),
    computeViewRectangle: () => undefined,
  };
  const credits = { addStaticCredit: vi.fn(), removeStaticCredit: vi.fn() };
  const postRender = event();
  const viewer = { scene: { postRender }, camera, container: { appendChild: vi.fn() }, creditDisplay: credits, isDestroyed: () => false } as unknown as CesiumWidget;
  let clock = 1000;
  const env = { doc: doc as unknown as Document, dpr: () => 1, now: () => clock, probe: false };
  const frame = (ms = 16) => { clock += ms; postRender.raise(); };
  return { viewer, env, canvas, doc, docListeners, credits, postRender, camera, strokes, frame };
}

const lastHold = () => governor.hold.mock.calls.at(-1);

describe("the wind layer", () => {
  beforeEach(() => { governor.hold.mockClear(); governor.wake.mockClear(); bake.calls = 0; });

  it("holds frames only while particles move inside the forecast", () => {
    const f = fakes();
    const layer = addWind(f.viewer, STEPS, f.env);
    expect(governor.hold).not.toHaveBeenCalled();
    layer.setTime(H);
    expect(lastHold()).toEqual(["wind", true]);
    layer.setTime(4 * H);
    expect(lastHold()).toEqual(["wind", false]);
    layer.setTime(2 * H);
    layer.setForm("still");
    expect(lastHold()).toEqual(["wind", false]);
    layer.setForm("particles");
    expect(lastHold()).toEqual(["wind", true]);
  });

  it("lets go while the page is hidden and takes the hold back when it is seen", () => {
    const f = fakes();
    addWind(f.viewer, STEPS, f.env).setTime(H);
    f.doc.visibilityState = "hidden";
    f.docListeners.get("visibilitychange")!();
    expect(lastHold()).toEqual(["wind", false]);
    f.doc.visibilityState = "visible";
    f.docListeners.get("visibilitychange")!();
    expect(lastHold()).toEqual(["wind", true]);
  });

  it("draws trails inside the forecast and clears the canvas outside it", () => {
    const f = fakes();
    const layer = addWind(f.viewer, STEPS, f.env);
    layer.setTime(H);
    for (let k = 0; k < 10; k++) f.frame(60);
    expect(f.canvas.dataset.form).toBe("particles");
    expect(f.strokes.n).toBeGreaterThan(0);
    expect(Number(f.canvas.dataset.drawn)).toBeGreaterThan(0);
    layer.setTime(-1);
    f.frame();
    expect(f.canvas.dataset.form).toBe("none");
  });

  it("bakes still lines once, again only for a new time or a resized canvas, not for each frame", () => {
    const f = fakes();
    const layer = addWind(f.viewer, STEPS, f.env);
    layer.setForm("still");
    layer.setTime(H);
    f.frame(600);
    f.frame(600);
    expect(bake.calls).toBe(1);
    f.canvas.clientWidth = 1000;
    f.frame(600);
    expect(bake.calls).toBe(2);
    layer.setTime(2 * H);
    f.frame(600);
    expect(bake.calls).toBe(3);
  });

  it("while the clock plays, re-bakes the still lines once a quarter hour of forecast time, not at each clock sample", () => {
    const f = fakes();
    const layer = addWind(f.viewer, STEPS, f.env);
    layer.setForm("still");
    layer.setTime(H);
    f.frame(600);
    expect(bake.calls).toBe(1);
    // The clock at 1x moves a few seconds between samples: the blend barely changes, so the lines stay.
    for (let s = 1; s <= 20; s++) { layer.setTime(H + s * 2_000); f.frame(600); }
    expect(bake.calls).toBe(1);
    layer.setTime(H + 15 * 60_000);
    f.frame(600);
    expect(bake.calls).toBe(2);
  });

  it("on stop, lets go of the hold, its listeners, its credit and its canvas, and ignores later calls", () => {
    const f = fakes();
    const layer = addWind(f.viewer, STEPS, f.env);
    expect(f.credits.addStaticCredit).toHaveBeenCalledTimes(1);
    layer.setTime(H);
    layer.stop();
    expect(lastHold()).toEqual(["wind", false]);
    expect(f.postRender.listeners.size).toBe(0);
    expect(f.camera.moveEnd.listeners.size).toBe(0);
    expect(f.docListeners.size).toBe(0);
    expect(f.credits.removeStaticCredit).toHaveBeenCalledWith(f.credits.addStaticCredit.mock.calls[0][0]);
    expect(f.canvas.remove).toHaveBeenCalled();
    const holds = governor.hold.mock.calls.length;
    layer.setTime(2 * H);
    layer.setForm("still");
    expect(governor.hold.mock.calls.length).toBe(holds);
  });
});
