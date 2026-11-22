// Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/director/timeline.test.mjs (camera seeking),
// src/director/director-dateline-seek.test.mjs and src/director/camera.test.mjs (the move test), rewritten for vitest.
import { describe, expect, it } from "vitest";
import { normalizeLongitude, poseAt, type Pose } from "./camera";

const camera = (lon: number, heading = 0): Pose => ({ lat: 10, lon, alt: 1000, heading, pitch: -40, roll: 0 });

describe("a camera pose part of the way from one to the next", () => {
  it("eases in and out (cubic) and turns the short way", () => {
    expect(poseAt(camera(20, 350), camera(24, 10), 0.5).heading).toBe(360);
    expect(poseAt(camera(20, 350), camera(24, 10), 0.25).lon).toBe(20.25);
    expect(poseAt(null, camera(20, 350), 0)).toEqual(camera(20, 350));
    expect(poseAt(camera(20), camera(24), 0.5).lon).toBe(22);
  });

  it("follows the short arc across the date line in both directions, with exact ends", () => {
    for (const [a, b] of [[179, -179], [-179, 179]]) {
      expect(Math.abs(poseAt(camera(a), camera(b), 0.5).lon)).toBe(180);
      expect(poseAt(camera(a), camera(b), 0).lon).toBe(a);
      expect(poseAt(camera(a), camera(b), 1).lon).toBe(b);
      expect(Math.abs(poseAt(camera(a), camera(b), 0.25).lon)).toBeGreaterThan(179);
    }
  });

  it("keeps exact ±180 ends and takes the short arc near the antipode", () => {
    for (const [a, b] of [[180, -180], [-180, 180]]) {
      expect(poseAt(camera(a), camera(b), 0).lon).toBe(a);
      expect(poseAt(camera(a), camera(b), 1).lon).toBe(b);
      expect(Math.abs(poseAt(camera(a), camera(b), 0.5).lon)).toBe(180);
    }
    // 10° E to 169.9° W is 179.9° westward through Greenwich, not 180.1° east.
    const mid = poseAt(camera(10), camera(-169.9), 0.5).lon;
    expect(mid).toBeGreaterThan(-81);
    expect(mid).toBeLessThan(-79);
  });

  it("turns heading and roll the short way for any angles", () => {
    const pose = (heading: number, roll: number): Pose => ({ ...camera(0), heading, roll });
    const mid = poseAt(pose(350, 350), pose(-350, -350), 0.5);
    for (const value of [mid.heading, mid.roll]) {
      const wrapped = ((value % 360) + 360) % 360;
      expect(wrapped < 1e-9 || 360 - wrapped < 1e-9).toBe(true);
    }
  });

  it("wraps a longitude into [-180, 180)", () => {
    expect(normalizeLongitude(190)).toBe(-170);
    expect(normalizeLongitude(-540)).toBe(-180);
    expect(normalizeLongitude(12.5)).toBe(12.5);
  });
});
