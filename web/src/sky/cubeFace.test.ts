import { describe, expect, it } from "vitest";
import { FACES, faceDirection, facePixel } from "./cubeFace";

describe("a direction on the sky box's faces", () => {
  it("puts each axis at the middle of its own face", () => {
    const size = 1024;
    expect(facePixel([1, 0, 0], size)).toEqual({ face: "positiveX", x: 512, y: 512 });
    expect(facePixel([-1, 0, 0], size)).toEqual({ face: "negativeX", x: 512, y: 512 });
    expect(facePixel([0, 1, 0], size)).toEqual({ face: "positiveY", x: 512, y: 512 });
    expect(facePixel([0, -1, 0], size)).toEqual({ face: "negativeY", x: 512, y: 512 });
    expect(facePixel([0, 0, 1], size)).toEqual({ face: "positiveZ", x: 512, y: 512 });
    expect(facePixel([0, 0, -1], size)).toEqual({ face: "negativeZ", x: 512, y: 512 });
  });

  it("follows WebGL's cube-map table, with the rows of each face flipped as Cesium uploads them", () => {
    // +X face: s = −z, t = −y. A little +y gives t < 0.5, which after the flip is a canvas row below the middle.
    const p = facePixel([1, 0.2, 0.1], 1000);
    expect(p.face).toBe("positiveX");
    expect(p.x).toBeCloseTo(450, 6);
    expect(p.y).toBeCloseTo(600, 6);
  });

  it("round-trips: the direction of a face's pixel lands on that pixel again", () => {
    const size = 512;
    for (const face of FACES) {
      for (const [x, y] of [[10.5, 20.5], [256, 256], [500.5, 3.5]]) {
        const back = facePixel(faceDirection(face, x, y, size), size);
        expect(back.face).toBe(face);
        expect(back.x).toBeCloseTo(x, 6);
        expect(back.y).toBeCloseTo(y, 6);
      }
    }
  });
});
