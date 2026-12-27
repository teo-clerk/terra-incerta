import { describe, expect, it } from "vitest";
import { clusters, hitTest, marksFirst, tandemLabel, type ScreenPoint } from "./picking";

const p = (id: string, x: number, y: number, label = id): ScreenPoint => ({ id, kind: "satellite", label, x, y });

describe("what a click or a tap lands on", () => {
  const points = [p("a", 100, 100), p("b", 108, 100), p("c", 300, 300)];
  it("returns every marker within the radius, nearest first", () => {
    expect(hitTest(points, 103, 100, 12).map((h) => h.id)).toEqual(["a", "b"]);
    expect(hitTest(points, 107, 100, 12).map((h) => h.id)).toEqual(["b", "a"]);
  });
  it("returns nothing when the click is on bare ground", () => {
    expect(hitTest(points, 200, 200, 12)).toEqual([]);
  });
  it("a finger reaches further than a mouse pointer", () => {
    expect(hitTest(points, 300, 318, 12)).toEqual([]);
    expect(hitTest(points, 300, 318, 22).map((h) => h.id)).toEqual(["c"]);
  });
});

describe("an area under the pointer", () => {
  it("answers only where no mark does", () => {
    const mark = { id: "m", beneath: false }, area = { id: "a", beneath: true };
    expect(marksFirst([area, mark])).toEqual([mark]);
    expect(marksFirst([area, { ...area, id: "b" }])).toHaveLength(2);
    expect(marksFirst([])).toEqual([]);
  });
});

describe("markers drawn on top of each other", () => {
  it("are grouped, so two satellites flying in tandem get one label", () => {
    const groups = clusters([p("6a", 50, 50), p("6b", 54, 52), p("far", 200, 50)], 18);
    expect(groups.map((g) => g.map((x) => x.id))).toEqual([["6a", "6b"], ["far"]]);
  });
  it("chains: a third marker touching the second joins the group", () => {
    expect(clusters([p("a", 0, 0), p("b", 15, 0), p("c", 30, 0)], 18).length).toBe(1);
  });
  it("names a tandem without repeating the shared part", () => {
    expect(tandemLabel(["SENTINEL-6A", "SENTINEL-6B"])).toBe("SENTINEL-6A · 6B");
    expect(tandemLabel(["SENTINEL-2B", "LANDSAT 9"])).toBe("SENTINEL-2B · LANDSAT 9");
    expect(tandemLabel(["SENTINEL-1C"])).toBe("SENTINEL-1C");
  });
});
