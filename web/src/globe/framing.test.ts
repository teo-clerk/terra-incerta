import { describe, expect, it } from "vitest";
import { bandLift, groundAngle, heightToFit, liftAngle, obliqueView, type Vec3 } from "./framing";

const RAD = Math.PI / 180;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: Vec3) => Math.sqrt(dot(a, a));

describe("the uncovered band of the canvas", () => {
  it("lifts nothing when the band is the whole canvas", () => {
    expect(bandLift(800, 0, 800)).toBe(0);
  });
  it("lifts by the distance between the canvas's middle and the band's middle", () => {
    // A phone: tabs cover the top 100 px, the sheet everything below 280 px.
    expect(bandLift(750, 100, 280)).toBe(185);
  });
  it("lifts nothing when nothing is left uncovered", () => {
    expect(bandLift(750, 300, 280)).toBe(0);
  });
  it("turns a lift in pixels into the angle the camera must look down by", () => {
    // 60° field of view over 600 px: the canvas edge, 300 px up, is 30° up.
    expect(liftAngle(300, 600, 60 * RAD)).toBeCloseTo(30 * RAD, 10);
    expect(liftAngle(0, 600, 60 * RAD)).toBe(0);
    expect(liftAngle(100, 0, 60 * RAD)).toBe(0);
  });
});

describe("an oblique view of a point", () => {
  it("stands the camera back along the line of sight, at the given range", () => {
    const v = obliqueView(0, -30 * RAD, 1000, 0);
    // Looking north and down 30°: the camera is south of the point and above it.
    expect(v.offset[0]).toBeCloseTo(0, 9);
    expect(v.offset[1]).toBeCloseTo(-1000 * Math.cos(30 * RAD), 9);
    expect(v.offset[2]).toBeCloseTo(500, 9);
    expect(len(v.offset)).toBeCloseTo(1000, 9);
  });
  it("looks at the point when there is nothing to lift", () => {
    const v = obliqueView(120 * RAD, -40 * RAD, 1, 0);
    const toPoint: Vec3 = [-v.offset[0], -v.offset[1], -v.offset[2]];
    expect(dot(v.direction, toPoint)).toBeCloseTo(1, 9);
    expect(dot(v.direction, v.up)).toBeCloseTo(0, 9);
    expect(len(v.up)).toBeCloseTo(1, 9);
  });
  it("turns down by the lift, so the point shows that far above the view's middle", () => {
    const lift = 15 * RAD;
    const v = obliqueView(290 * RAD, -32 * RAD, 1, lift);
    const toPoint: Vec3 = [-v.offset[0], -v.offset[1], -v.offset[2]];
    expect(Math.acos(dot(v.direction, toPoint))).toBeCloseTo(lift, 9);
    // Above the middle, not below it: the point lies on the camera's up side.
    expect(dot(v.up, toPoint)).toBeGreaterThan(0);
    expect(dot(v.direction, v.up)).toBeCloseTo(0, 9);
  });
});

describe("a straight-down view, moved so the point shows above the middle", () => {
  it("moves nothing for no lift", () => {
    expect(groundAngle(1_000_000, 0)).toBe(0);
  });
  it("moves by about height × tan(angle) on the ground when close to it", () => {
    const theta = groundAngle(10_000, 10 * RAD)!;
    expect(theta * 6_371_000).toBeCloseTo(10_000 * Math.tan(10 * RAD), -1);
  });
  it("moves further than flat ground would allow when high up, because the Earth curves away", () => {
    const theta = groundAngle(3_000_000, 15 * RAD)!;
    expect(theta * 6_371_000).toBeGreaterThan(3_000_000 * Math.tan(15 * RAD));
  });
  it("gives up when that line of sight misses the Earth", () => {
    expect(groundAngle(20_000_000, 20 * RAD)).toBeNull();
  });
});

describe("the height that fits a picture's width", () => {
  it("is lower on a wide screen than on a tall phone, where the width sees less", () => {
    const wide = heightToFit(25_000, Math.PI / 3, 1440 / 900);
    const tall = heightToFit(25_000, Math.PI / 3, 390 / 844);
    expect(wide).toBeCloseTo((12_500 / Math.tan(Math.PI / 6)) * 1.15, 0);
    expect(tall).toBeGreaterThan(2 * wide);
    expect(tall).toBeLessThan(60_000);
  });
});
