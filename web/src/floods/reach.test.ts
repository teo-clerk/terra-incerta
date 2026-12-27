import { describe, expect, it } from "vitest";
import { FILL_BELOW_M, inBox, inReach, insidePolygons, isSeen, MAX_FILLS, nextFill, viewHeightM } from "./reach";

const square = (lon: number, lat: number, d: number): [number, number][] => [[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]];

describe("which areas are filled", () => {
  const H = 100_000;
  const at = (entries: [string, number][]) => new Map(entries);

  it("reaches twice the camera's height and 100 km", () => {
    expect([inReach(300_000, H), inReach(300_001, H)]).toEqual([true, false]);
  });

  it("builds the nearest in reach that is not built, and nothing from high up or out of reach", () => {
    const d = at([["a", 200_000], ["b", 50_000], ["c", 900_000]]);
    expect(nextFill(d, [], H)).toEqual({ build: "b", drop: null });
    expect(nextFill(d, ["b"], H)).toEqual({ build: "a", drop: null });
    expect(nextFill(d, ["a", "b"], H)).toBeNull();
    expect(nextFill(d, [], FILL_BELOW_M)).toBeNull();
    expect(nextFill(at([["x", Number.POSITIVE_INFINITY]]), [], H)).toBeNull();
  });

  it("builds the opened area first when it is in reach, and never lets it go for another", () => {
    const d = at([["near", 10_000], ["opened", 200_000], ["gone", 900_000]]);
    expect(nextFill(d, [], H, "opened")).toEqual({ build: "opened", drop: null });
    expect(nextFill(d, [], H, "gone")).toEqual({ build: "near", drop: null });
    const eight = Array.from({ length: MAX_FILLS }, (_, i): [string, number] => [`k${i}`, 10_000 * (i + 1)]);
    expect(nextFill(at([...eight, ["near", 5_000]]), eight.map(([id]) => id), H, "k7")).toEqual({ build: "near", drop: "k6" });
  });

  it("leaves out an area of only a few pixels from this height", () => {
    const box = [10, 0, 10.02, 0.01];  // 2.2 km across
    expect([isSeen(box, 400_000), isSeen(box, 500_000)]).toEqual([true, false]);
  });

  it("keeps at most eight, letting the farthest go only for a nearer one", () => {
    const eight = Array.from({ length: MAX_FILLS }, (_, i): [string, number] => [`k${i}`, 10_000 * (i + 1)]);
    const built = eight.map(([id]) => id);
    expect(nextFill(at([...eight, ["near", 5_000]]), built, H)).toEqual({ build: "near", drop: "k7" });
    expect(nextFill(at([...eight, ["far", 90_000]]), built, H)).toBeNull();
    // One no longer drawn at the clock's time (no distance) goes first.
    const gone = at([...eight, ["far", 90_000]]).set("k2", Number.POSITIVE_INFINITY);
    expect(nextFill(gone, built, H)).toEqual({ build: "far", drop: "k2" });
  });
});

describe("a click inside a mapped polygon", () => {
  const holed = [square(10, 10, 1), square(10, 10, 0.2)];
  it("is inside an outline and not in its hole (even-odd over the rings)", () => {
    expect(insidePolygons(10.5, 10, [holed])).toBe(true);
    expect(insidePolygons(10, 10, [holed])).toBe(false);
    expect(insidePolygons(11.5, 10, [holed])).toBe(false);
    expect(insidePolygons(20, 20, [holed, [square(20, 20, 1)]])).toBe(true);
  });
  it("is first tried against the area's box", () => {
    expect([inBox({ lon: 1, lat: 1 }, [0, 0, 2, 2]), inBox({ lon: 3, lat: 1 }, [0, 0, 2, 2])]).toEqual([true, false]);
  });
});

describe("how high an area is looked at from", () => {
  it("is a few times its span, never closer than 17 km nor so high its fill is not built", () => {
    expect(viewHeightM([73.49, 1.82, 73.51, 1.85])).toBe(17_000);
    const milagro = viewHeightM([-79.75, -2.17, -79.54, -2.05]);
    expect(milagro).toBeGreaterThan(50_000);
    expect(milagro).toBeLessThan(70_000);
    expect(viewHeightM([0, 0, 20, 20])).toBeLessThan(FILL_BELOW_M);
  });
});
