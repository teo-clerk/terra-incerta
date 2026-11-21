import { describe, expect, it } from "vitest";
import { tileKmAt } from "./tileSize";

describe("a map tile's width on the ground", () => {
  it("halves with each zoom and narrows towards the poles, never below a kilometre", () => {
    expect(tileKmAt(0, 12)).toBe(10);
    expect(tileKmAt(41.83, 12)).toBe(7);
    expect(tileKmAt(0, 11)).toBe(20);
    expect(tileKmAt(0, 20)).toBe(1);
  });
});
