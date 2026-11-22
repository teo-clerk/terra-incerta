import { describe, expect, it } from "vitest";
import { boxMiddle, shareOf, SPLIT_STEPS, SPLIT_THUMB, startShare, stepped, valueOf } from "./split";

describe("the divider between a fire's two pictures", () => {
  it("puts Cesium's split exactly under the grip's centre, which runs from half a grip in from each edge", () => {
    expect(shareOf(0, 1000)).toBeCloseTo(SPLIT_THUMB / 2 / 1000);
    expect(shareOf(SPLIT_STEPS, 1000)).toBeCloseTo(1 - SPLIT_THUMB / 2 / 1000);
    expect(shareOf(SPLIT_STEPS / 2, 1000)).toBeCloseTo(0.5);
  });

  it("turns a share back into the input's value, held within its range", () => {
    for (const v of [0, 137, 500, 999, SPLIT_STEPS]) expect(valueOf(shareOf(v, 1440), 1440)).toBe(v);
    expect(valueOf(0, 1440)).toBe(0);
    expect(valueOf(1, 1440)).toBe(SPLIT_STEPS);
  });

  it("falls back to the plain share before the globe has a width", () => {
    expect(shareOf(250, 0)).toBe(0.25);
    expect(valueOf(0.25, 0)).toBe(250);
  });

  it("moves a hundredth per arrow key, a tenth per page key, and to the ends with Home and End", () => {
    expect(stepped(500, "ArrowRight")).toBe(510);
    expect(stepped(500, "ArrowDown")).toBe(490);
    expect(stepped(500, "PageUp")).toBe(600);
    expect(stepped(995, "ArrowUp")).toBe(SPLIT_STEPS);
    expect(stepped(500, "Home")).toBe(0);
    expect(stepped(500, "End")).toBe(SPLIT_STEPS);
    expect(stepped(500, "a")).toBeNull();
  });
});

describe("where the divider starts", () => {
  it("runs through the middle of the box on screen, kept a tenth from either edge", () => {
    expect(startShare(360, 1200)).toBeCloseTo(0.3);
    expect(startShare(20, 1200)).toBeCloseTo(0.1);
    expect(startShare(1190, 1200)).toBeCloseTo(0.9);
  });

  it("is not moved when the box's middle is off the screen or the canvas has no width", () => {
    expect(startShare(null, 1200)).toBeNull();
    expect(startShare(-5, 1200)).toBeNull();
    expect(startShare(1300, 1200)).toBeNull();
    expect(startShare(Number.NaN, 1200)).toBeNull();
    expect(startShare(300, 0)).toBeNull();
  });

  it("finds a box's middle, over the antimeridian too", () => {
    expect(boxMiddle({ west: 12.35, south: 41.8, east: 12.65, north: 42 })).toEqual({ lon: 12.5, lat: 41.9 });
    const over = boxMiddle({ west: 179.8, south: 66, east: 180.4, north: 66.2 });
    expect(over.lon).toBeCloseTo(-179.9);
    expect(over.lat).toBeCloseTo(66.1);
  });
});

