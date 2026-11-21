import { describe, expect, it } from "vitest";
import { shareOf, SPLIT_STEPS, SPLIT_THUMB, stepped, valueOf } from "./split";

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
