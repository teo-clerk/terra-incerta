// Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/director/timeline.test.mjs, rewritten for vitest
// over chapters (a flight then a hold each). Two changes are pinned here: a 0-second flight is a cut, and an empty or
// zero-length story seeks to its start, never to NaN.
import { describe, expect, it } from "vitest";
import type { Pose } from "./camera";
import { chapterTiming, seek, type Timed } from "./timeline";

const camera = (lon: number, heading = 0): Pose => ({ lat: 10, lon, alt: 1000, heading, pitch: -40, roll: 0 });
const STORY: Timed[] = [
  { flightSec: 2, holdSec: 1, camera: camera(20, 350) },
  { flightSec: 4, holdSec: 3, camera: camera(24, 10) },
];

describe("a story's time", () => {
  it("counts flight and hold; an exact boundary is the next chapter", () => {
    const t = chapterTiming(STORY, 1);
    expect(t.startSec).toBe(3);
    expect(t.endSec).toBe(10);
    const at = (p: number) => seek(STORY, p, camera(0))!;
    expect(at(-1).index).toBe(0);
    expect(at(0.3).index).toBe(1);
    expect(at(0.3).cameraProgress).toBe(0);
    expect(at(0.5).cameraProgress).toBe(0.5);
    expect(at(0.5).camera.lon).toBe(22);
    expect(at(0.8).holdElapsedSec).toBeCloseTo(1, 9);
    expect(at(2).holdProgress).toBe(1);
    expect(at(0).elapsedSec).toBe(0);
    expect(seek([], 1, camera(0))).toBeNull();
  });

  it("flies the first chapter from where the camera was", () => {
    const first = seek(STORY, 1 / 30, camera(10))!;
    expect(first.index).toBe(0);
    expect(first.camera.lon).toBeGreaterThan(10);
    expect(first.camera.lon).toBeLessThan(20);
  });

  it("cuts to a chapter whose flight is 0 seconds", () => {
    const cuts: Timed[] = [{ flightSec: 0, holdSec: 5, camera: camera(20) }, { flightSec: 0, holdSec: 5, camera: camera(40) }];
    expect(seek(cuts, 0, camera(0))!.camera.lon).toBe(20);
    expect(seek(cuts, 0.5, camera(0))!.camera.lon).toBe(40);
    expect(seek(cuts, 0.5, camera(0))!.cameraProgress).toBe(1);
  });

  it("seeks a story of no length to its start, never to NaN", () => {
    const still: Timed[] = [{ flightSec: 0, holdSec: 0, camera: camera(20) }];
    const at = seek(still, 0.7, camera(0))!;
    expect(at.progress).toBe(0);
    expect(at.camera.lon).toBe(20);
    expect(Number.isNaN(chapterTiming(still, 0).startProgress)).toBe(false);
  });

  it("lands in a chapter when seeking to its start, for any number and length of chapters", () => {
    const misses: string[] = [];
    for (let count = 2; count <= 12; count += 1) {
      for (let flightTenths = 1; flightTenths <= 100; flightTenths += 3) {
        for (let holdTenths = 0; holdTenths <= 50; holdTenths += 5) {
          const chapters = Array.from({ length: count }, (_, i): Timed => ({
            // Every third chapter is longer, so boundaries are not all equal steps.
            flightSec: flightTenths / 10 + (i % 3 === 2 ? 1.7 : 0), holdSec: holdTenths / 10, camera: camera(20),
          }));
          chapters.forEach((_, index) => {
            const { startProgress, startSec } = chapterTiming(chapters, index);
            const at = seek(chapters, startProgress, camera(0))!;
            const before = seek(chapters, startProgress * (1 - Number.EPSILON), camera(0))!;
            if (at.index !== index || at.elapsedSec < startSec || before.index !== Math.max(0, index - 1))
              misses.push(`${count}x${flightTenths}/${holdTenths}#${index}`);
          });
        }
      }
    }
    expect(misses.slice(0, 5)).toEqual([]);
  });
});
