import { describe, expect, it } from "vitest";
import { cellIdAt, forward } from "./hexgrid";

// The same places as the job's grid (src/eoatlas/feeds/hexgrid.py), with the cells and plane coordinates it gives.
const JOB: [number, number, string, number, number][] = [
  [52, 10, "e50:0,0", 0, 0],
  [59.5, 26, "e50:4,13", 895921.205, 935133.155],
  [41.6, 41.2, "e50:33,-8", 2520871.847, -620094.352],
  [35, 33.4, "e50:35,-21", 2118239.832, -1558005.05],
  [37.1, -7.7, "e50:-8,-20", -1567361.846, -1469687.229],
  [60.1, 24.9, "e50:3,13", 820795.294, 986850.547],
];

describe("the map's grid, as the job draws it", () => {
  it("puts a place in the plane where the job does", () => {
    for (const [lat, lon, , x, y] of JOB) {
      const [px, py] = forward(lat, lon);
      expect(px).toBeCloseTo(x, 2);
      expect(py).toBeCloseTo(y, 2);
    }
  });

  it("puts a place in the cell the job does", () => {
    for (const [lat, lon, id] of JOB) expect(cellIdAt(lat, lon, 50)).toBe(id);
  });

  it("puts a place in the cell the job does at the shipped size, 75 km", () => {
    const shipped: [number, number, string][] = [
      [52, 10, "e75:0,0"], [59.5, 26, "e75:3,8"], [41.6, 41.2, "e75:22,-5"],
      [35, 33.4, "e75:23,-14"], [37.1, -7.7, "e75:-6,-13"], [60.1, 24.9, "e75:2,9"],
    ];
    for (const [lat, lon, id] of shipped) expect(cellIdAt(lat, lon, 75)).toBe(id);
  });

  it("names a cell's size in its id", () => {
    expect(cellIdAt(52, 10, 25)).toBe("e25:0,0");
  });
});
