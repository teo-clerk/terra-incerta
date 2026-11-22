import { Cartesian3, Math as CesiumMath, Matrix4 } from "@cesium/engine";
import { describe, expect, it } from "vitest";
import { project, screenView, toEcef, WGS84_A } from "./project";

const W = 1600, HT = 1000, FOVY = CesiumMath.toRadians(40);
/** A camera on the x axis, ``d`` from the Earth's centre, looking at it with north up (east is to the right). */
function camera(d: number) {
  const position = new Cartesian3(d, 0, 0), direction = new Cartesian3(-1, 0, 0), up = new Cartesian3(0, 0, 1);
  const right = Cartesian3.cross(direction, up, new Cartesian3());
  const view = Matrix4.computeView(position, direction, up, right, new Matrix4());
  const proj = Matrix4.computePerspectiveFieldOfView(FOVY, W / HT, 1, 1e9, new Matrix4());
  return screenView(Matrix4.toArray(Matrix4.multiply(proj, view, new Matrix4())), position, W, HT);
}
/** Where a point should be, from the camera's own axes (independent of the matrices). */
function expected(d: number, p: Float64Array): [number, number] {
  const depth = d - p[0], t = Math.tan(FOVY / 2);
  return [W / 2 + (p[1] / (depth * t * (W / HT))) * (W / 2), HT / 2 - (p[2] / (depth * t)) * (HT / 2)];
}

describe("points on the Earth projected to the wind's canvas", () => {
  it("puts a surface point where Cesium's own geodesy has it", () => {
    const p = new Float64Array(3);
    for (const [lon, lat] of [[0, 0], [12.5, 41.9], [-120, -33], [179.9, 89]]) {
      toEcef(lon, lat, p);
      const c = Cartesian3.fromDegrees(lon, lat, 0);
      expect(Math.hypot(p[0] - c.x, p[1] - c.y, p[2] - c.z)).toBeLessThan(1e-6);
    }
  });

  it("projects as the camera sees: centre, east to the right, north up", () => {
    const d = 4 * WGS84_A, view = camera(d), p = new Float64Array(3), out = new Float64Array(2);
    for (const [lon, lat] of [[0, 0], [10, 0], [0, 15], [-20, -25]]) {
      toEcef(lon, lat, p);
      expect(project(view, p[0], p[1], p[2], out)).toBe(true);
      const [x, y] = expected(d, p);
      expect(out[0]).toBeCloseTo(x, 6);
      expect(out[1]).toBeCloseTo(y, 6);
    }
    toEcef(10, 0, p);
    project(view, p[0], p[1], p[2], out);
    expect(out[0]).toBeGreaterThan(W / 2);
  });

  it("hides points beyond the horizon, behind the camera, or off the canvas", () => {
    const view = camera(4 * WGS84_A), p = new Float64Array(3), out = new Float64Array(2);
    toEcef(80, 0, p);
    expect(project(view, p[0], p[1], p[2], out)).toBe(false);
    toEcef(180, 0, p);
    expect(project(view, p[0], p[1], p[2], out)).toBe(false);
    const close = camera(WGS84_A + 500_000);
    // Above the horizon from 500 km up, but far off the canvas's side.
    toEcef(15, 0, p);
    expect(project(close, p[0], p[1], p[2], out)).toBe(false);
  });
});
