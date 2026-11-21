import { afterEach, describe, expect, it, vi } from "vitest";
import type { CesiumWidget } from "@cesium/engine";
import { holdGroundClear, START_DELAY_MS, startLater } from "./session";

describe("starting a session after a pause", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("starts only once the visitor has stayed on the place, and stops what it started", () => {
    vi.useFakeTimers();
    const stop = vi.fn();
    const start = vi.fn(() => stop);
    const cancel = startLater(start);
    vi.advanceTimersByTime(START_DELAY_MS - 1);
    expect(start).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(start).toHaveBeenCalledTimes(1);
    cancel();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("asks nothing for a place passed over within the pause", () => {
    vi.useFakeTimers();
    const start = vi.fn(() => () => {});
    startLater(start)();
    vi.advanceTimersByTime(START_DELAY_MS * 2);
    expect(start).not.toHaveBeenCalled();
  });
});

describe("clearing the ground under the picture", () => {
  const globeOf = () => {
    const scene = { globe: { lightingFadeOutDistance: 0, lightingFadeInDistance: 1 }, fog: { visualDensityScalar: 0.15 } };
    return { scene, isDestroyed: () => false } as unknown as CesiumWidget & { scene: typeof scene };
  };
  const values = (v: ReturnType<typeof globeOf>) => [v.scene.globe.lightingFadeOutDistance, v.scene.globe.lightingFadeInDistance, v.scene.fog.visualDensityScalar];

  it("dials out the atmosphere and fog near the ground with uniforms, and puts them back", () => {
    const viewer = globeOf();
    const release = holdGroundClear(viewer);
    const [out, inn, fog] = values(viewer);
    expect(out).toBeGreaterThan(6_378_137 + 300_000);
    expect(inn).toBeGreaterThan(out);
    expect(fog).toBe(0);
    release();
    release(); // a second release changes nothing
    expect(values(viewer)).toEqual([0, 1, 0.15]);
  });

  it("puts the values back only when the last of two overlapping pictures lets go, whichever order they go in", () => {
    for (const order of [[0, 1], [1, 0]]) {
      const viewer = globeOf();
      const holds = [holdGroundClear(viewer), holdGroundClear(viewer)];
      holds[order[0]]();
      expect(values(viewer)[2]).toBe(0);
      holds[order[1]]();
      expect(values(viewer)).toEqual([0, 1, 0.15]);
    }
  });
});

