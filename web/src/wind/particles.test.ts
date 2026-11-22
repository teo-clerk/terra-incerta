import { Cartesian3, Math as CesiumMath, Matrix4 } from "@cesium/engine";
import { describe, expect, it } from "vitest";
import type { WindField } from "./model";
import { makeBuckets, makePool, particleCount, PARTICLE_CAP, segments, stepPool, TRAIL, windSeconds } from "./particles";
import { screenView, WGS84_A } from "./project";

const NX = 360, NY = 181;
const uniform = (u: number, v: number): WindField =>
  ({ u: new Float32Array(NX * NY).fill(u), v: new Float32Array(NX * NY).fill(v), nx: NX, ny: NY, lo1: 0, la1: 90, dx: 1, dy: 1 });
const W = 1600, HT = 1000;
function view(d = 3 * WGS84_A) {
  const position = new Cartesian3(d, 0, 0), direction = new Cartesian3(-1, 0, 0), up = new Cartesian3(0, 0, 1);
  const m = Matrix4.multiply(Matrix4.computePerspectiveFieldOfView(CesiumMath.toRadians(40), W / HT, 1, 1e9, new Matrix4()),
    Matrix4.computeView(position, direction, up, Cartesian3.cross(direction, up, new Cartesian3()), new Matrix4()), new Matrix4());
  return screenView(Matrix4.toArray(m), position, W, HT);
}
/** Spawns each particle at the next of these places, in turn. */
function spawner(places: [number, number][]) {
  let k = 0;
  return (out: Float64Array) => { const [lon, lat] = places[k++ % places.length]; out[0] = lon; out[1] = lat; return true; };
}
const rand = () => 0.5;

describe("how many particles, and how fast they move", () => {
  it("scales with the Earth's disc on the canvas, and is capped", () => {
    const far = particleCount(1440, 900, 4 * WGS84_A, CesiumMath.toRadians(60));
    const near = particleCount(1440, 900, WGS84_A + 300_000, CesiumMath.toRadians(60));
    expect(far).toBeGreaterThan(200);
    expect(near).toBeGreaterThan(far);
    expect(particleCount(4000, 3000, WGS84_A + 300_000, CesiumMath.toRadians(60))).toBe(PARTICLE_CAP);
    expect(particleCount(390, 844, 4 * WGS84_A, CesiumMath.toRadians(60))).toBeLessThan(far);
  });

  it("moves a 10 m/s wind the same number of pixels a second at any height", () => {
    // Twice the height, twice the metres in a pixel: twice the wind's seconds for one wall second.
    expect(windSeconds(1000, 1000) / windSeconds(500, 1000)).toBeCloseTo(2, 9);
    expect(windSeconds(500, 2000)).toBeCloseTo(2 * windSeconds(500, 1000), 9);
  });
});

describe("the particles' trails", () => {
  it("carry each particle downwind and draw its trail from the newest point, fading back", () => {
    const pool = makePool(4);
    const east = uniform(10, 0);
    const spawn = spawner([[0, 0], [5, 5], [-5, -5], [0, 10]]);
    for (let f = 0; f < 40; f++) stepPool(pool, east, 600, 50, spawn, rand);
    expect(pool.lon[0]).toBeGreaterThan(0);
    expect(pool.lat[0]).toBeCloseTo(0, 9);
    const buckets = makeBuckets(4);
    const drawn = segments(pool, view(), buckets);
    expect(drawn).toBe(4 * (TRAIL - 1));
    // 10 m/s is the fastest bucket; age 0 (the newest segment) first.
    const fastest = buckets.count.length / (TRAIL - 1) - 1;
    expect(buckets.count[fastest * (TRAIL - 1)]).toBe(4);
    const [x0, , x1] = buckets.coords[fastest * (TRAIL - 1)];
    expect(x1).toBeGreaterThan(x0);
  });

  it("respawns a particle at the end of its life, and draws no segment across its jump", () => {
    const pool = makePool(1);
    const spawn = spawner([[0, 0], [20, 20]]);
    const east = uniform(10, 0);
    let frames = 0;
    while (pool.lat[0] < 10 && frames < 1000) { stepPool(pool, east, 600, 50, spawn, rand); frames++; }
    expect(pool.lat[0]).toBe(20);
    expect(pool.len[0]).toBe(1);
    expect(segments(pool, view(), makeBuckets(1))).toBe(0);
  });

  it("lets a particle go where it leaves the view, and draws nothing of it", () => {
    const pool = makePool(1);
    stepPool(pool, uniform(10, 0), 600, 50, spawner([[100, 0]]), rand);
    stepPool(pool, uniform(10, 0), 600, 50, spawner([[100, 0]]), rand);
    expect(segments(pool, view(), makeBuckets(1))).toBe(0);
    expect(pool.len[0]).toBe(0);
  });

  it("uses only the particles asked for, and a spawn that finds no ground leaves one idle", () => {
    const pool = makePool(10);
    pool.active = 3;
    stepPool(pool, uniform(1, 1), 600, 50, () => false, rand);
    expect([...pool.len]).toEqual(new Array(10).fill(0));
    stepPool(pool, uniform(1, 1), 600, 50, spawner([[0, 0]]), rand);
    expect([...pool.len].filter((n) => n > 0)).toHaveLength(3);
  });
});
