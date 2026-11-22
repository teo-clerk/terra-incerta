import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { facePixel } from "./cubeFace";
import { placeStars, skyFaceSize, starScale } from "./placeStars";
import { precessFromJ2000 } from "./precession";
import { decodeStars, isStarPack, raDecToUnitVector, starAppearance, type Star } from "./stars";

const AT = Date.UTC(2026, 10, 22);
const star = (ra: number, dec: number, vmag = 1): Star => ({ dir: raDecToUnitVector(ra, dec), ...starAppearance(vmag), rgb: [1, 1, 1] });
const count = (placed: ReturnType<typeof placeStars>) => Object.values(placed).reduce((n, list) => n + list.length, 0);

describe("stars placed on the sky box's faces", () => {
  it("puts a star where its direction of date lands, with its size in face pixels", () => {
    const sirius = star(101.287, -16.716, -1.46);
    const placed = placeStars([sirius], AT, 2048, 1.5);
    const at = facePixel(precessFromJ2000(sirius.dir, AT), 2048);
    expect(placed[at.face]).toHaveLength(1);
    expect(placed[at.face][0].x).toBeCloseTo(at.x, 6);
    expect(placed[at.face][0].y).toBeCloseTo(at.y, 6);
    const u = (2 * at.x) / 2048 - 1, v = (2 * at.y) / 2048 - 1;
    expect(placed[at.face][0].sigma).toBeCloseTo(sirius.sigmaPx * 1.5 * (Math.PI / 4) * (1 + u * u + v * v), 9);
    expect(count(placed)).toBe(1);
  });

  it("sizes a dot for the face's projection, so a star looks round and the same size at a face's centre and edge", () => {
    // Along the line from the face's centre a face pixel spans 1 / (1 + u² + v²) of its central angle; across that
    // line, 1 / √(1 + u² + v²). The dot is an ellipse on the face, so it is round on the sky.
    const J2000 = Date.UTC(2000, 0, 1, 12);
    const mean = star(0, 0).sigmaPx;
    const centre = placeStars([star(0, 0)], J2000, 1024, 1).positiveX[0];
    expect(centre.sigma / mean).toBeCloseTo(Math.PI / 4, 2);
    expect(centre.across / mean).toBeCloseTo(Math.PI / 4, 2);
    const edge = placeStars([star(44.99, 0)], J2000, 1024, 1).positiveX[0];
    expect(edge.sigma / mean).toBeCloseTo(Math.PI / 2, 2);
    expect(edge.across / mean).toBeCloseTo((Math.PI / 4) * Math.SQRT2, 2);
    // Its long axis points away from the face's centre.
    expect(Math.hypot(edge.x - 512, edge.y - 512)).toBeGreaterThan(500);
    const away = Math.atan2(edge.y - 512, edge.x - 512);
    expect(Math.cos(edge.angle - away)).toBeCloseTo(1, 3);
  });

  it("draws a star near an edge on both faces, and one near a corner on all three", () => {
    // Directions of date chosen on the edge and corner; the J2000 vector is found by undoing precession's small turn.
    const nearEdge = placeStars([star(45, 0.2)], Date.UTC(2000, 0, 1, 12), 1024, 1);
    expect(count(nearEdge)).toBe(2);
    const nearCorner = placeStars([star(45, 35.2644)], Date.UTC(2000, 0, 1, 12), 1024, 1);
    expect(count(nearCorner)).toBe(3);
  });

  it("places the whole catalogue with finite numbers, each star at least once", () => {
    const pack: unknown = JSON.parse(readFileSync(new URL("../../public/data/sky/bright_stars.json", import.meta.url), "utf8"));
    if (!isStarPack(pack)) throw new Error("not a star pack");
    const stars = decodeStars(pack);
    const placed = placeStars(stars, AT, 2048, 1);
    expect(count(placed)).toBeGreaterThanOrEqual(stars.length);
    expect(count(placed)).toBeLessThan(stars.length * 1.05);
    for (const list of Object.values(placed)) {
      for (const p of list) expect([p.x, p.y, p.sigma, p.alpha].every(Number.isFinite)).toBe(true);
    }
  });
});

describe("the sky's face size and scale", () => {
  it("is 2048 px, or 1024 on a phone, a touch screen, a low-memory device or with Save-Data", () => {
    expect(skyFaceSize({ saveData: false, coarsePointer: false, deviceMemoryGb: 8 }, false)).toBe(2048);
    expect(skyFaceSize({ saveData: false, coarsePointer: false, deviceMemoryGb: null }, false)).toBe(2048);
    expect(skyFaceSize({ saveData: false, coarsePointer: false, deviceMemoryGb: 8 }, true)).toBe(1024);
    expect(skyFaceSize({ saveData: false, coarsePointer: true, deviceMemoryGb: 8 }, false)).toBe(1024);
    expect(skyFaceSize({ saveData: false, coarsePointer: false, deviceMemoryGb: 4 }, false)).toBe(1024);
    expect(skyFaceSize({ saveData: true, coarsePointer: false, deviceMemoryGb: 8 }, false)).toBe(1024);
  });

  it("turns a CSS pixel on screen into face pixels from the camera's field of view", () => {
    // 60° across the wider side of 1440 × 900 is 0.0417° a pixel; a 2048 px face is 0.0439° a pixel.
    expect(starScale(Math.PI / 3, 1440, 900, 2048)).toBeCloseTo((60 / 1440) / (90 / 2048), 9);
    expect(starScale(Math.PI / 3, 390, 844, 1024)).toBeCloseTo((60 / 844) / (90 / 1024), 9);
  });

  it("falls back to one face pixel a CSS pixel when the canvas has no size yet, rather than an infinite dot", () => {
    expect(starScale(Math.PI / 3, 0, 0, 2048)).toBe(1);
    expect(starScale(Number.NaN, 1440, 900, 2048)).toBe(1);
  });
});
