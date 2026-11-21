import { describe, expect, it } from "vitest";
import { finestM, hatchAt, LAYOUT, missingAssets, MODES, ndvi, reflectance, SCL_WORDS, stretch, stretchLut } from "./bands";
import type { Scene, SceneAsset } from "./stac";

const asset = (res: number): SceneAsset => ({ href: "x", affine: { x0: 0, y0: 0, res }, width: 1, height: 1, scale: 0.0001, offset: -0.1, fileSize: 1 });
const scene = (roles: Partial<Record<keyof Scene["assets"], number>>) =>
  ({ assets: Object.fromEntries(Object.entries(roles).map(([r, res]) => [r, asset(res as number)])) }) as unknown as Scene;

describe("what each way of seeing reads", () => {
  it("names the files of each mode, the picture or bands first and the mask last", () => {
    expect(MODES.true.assets).toEqual(["visual"]);
    expect(MODES.vegetation.assets).toEqual(["red", "nir", "scl"]);
    expect(MODES.infrared.assets).toEqual(["swir22", "nir08", "red"]);
    expect(MODES.vegetation.masked).toBe(true);
    expect(MODES.true.masked || MODES.infrared.masked).toBe(false);
  });

  it("says which files a scene lacks for a mode", () => {
    const s = scene({ visual: 10, red: 10, scl: 20 });
    expect(missingAssets(s, "true")).toEqual([]);
    expect(missingAssets(s, "vegetation")).toEqual(["nir"]);
    expect(missingAssets(s, "infrared")).toEqual(["swir22", "nir08"]);
  });

  it("serves a mode no finer than its coarsest band, the mask aside", () => {
    const s = scene({ visual: 10, red: 10, nir: 10, nir08: 20, swir22: 20, scl: 20 });
    expect(finestM(s, "true")).toBe(10);
    expect(finestM(s, "vegetation")).toBe(10); // the 20 m mask only decides where to hatch
    expect(finestM(s, "infrared")).toBe(20);
  });

  it("expects the picture as three bytes, bands as 16-bit words and the mask as one byte", () => {
    expect(LAYOUT.visual).toEqual({ samples: 3, bytesPerSample: 1 });
    expect(LAYOUT.red).toEqual({ samples: 1, bytesPerSample: 2 });
    expect(LAYOUT.scl).toEqual({ samples: 1, bytesPerSample: 1 });
  });
});

describe("band maths", () => {
  it("turns a stored number into surface reflectance with the catalogue's scale and offset", () => {
    expect(reflectance(3000, 0.0001, -0.1)).toBeCloseTo(0.2);
    expect(reflectance(2000, 0.0001, 0)).toBeCloseTo(0.2);
  });

  it("computes NDVI, and declines where the ground is too dark to say", () => {
    expect(ndvi(0.05, 0.45)).toBeCloseTo(0.8);
    expect(ndvi(0.2, 0.1)).toBeCloseTo(-1 / 3);
    expect(ndvi(0.003, 0.004)).toBeNull();
    // Below-zero reflectance (the offset over dark water) counts as zero, so NDVI stays within −1 … 1.
    expect(ndvi(-0.02, 0.03)).toBe(1);
    expect(ndvi(0.03, -0.02)).toBe(-1);
  });

  it("stretches reflectance 0 … 0.5 onto 0 … 255, brightening the shadows, with leaves short of white", () => {
    expect(stretch(0)).toBe(0);
    expect(stretch(-0.05)).toBe(0);
    expect(stretch(0.5)).toBe(255);
    expect(stretch(0.9)).toBe(255);
    expect(stretch(0.25)).toBeGreaterThan(128); // gamma lifts the middle
    expect(stretch(0.4)).toBeLessThan(235); // dense leaves in near-infrared
  });

  it("looks the stretch up by stored number, for the catalogue's scale and offset", () => {
    const lut = stretchLut(0.0001, -0.1);
    expect(lut.length).toBe(65536);
    expect(lut[3000]).toBe(stretch(0.2));
    expect(stretchLut(0.0001, -0.1)).toBe(lut); // built once
  });
});

describe("hatching where the mask has no evidence", () => {
  it("draws two-pixel diagonal stripes every eight pixels", () => {
    const row = Array.from({ length: 8 }, (_, x) => hatchAt(x, 0));
    expect(row).toEqual([true, true, false, false, false, false, false, false]);
    expect(hatchAt(7, 1)).toBe(true);
  });

  it("continues across a tile seam, because 256 px tiles start on the stripes' period", () => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) expect(hatchAt(x, y)).toBe(hatchAt(x + 256, y + 256));
  });
});

describe("the scene's own words for its mask classes", () => {
  it("has a name for each of the twelve classes", () => {
    expect(SCL_WORDS).toHaveLength(12);
    expect(SCL_WORDS[9]).toBe("cloud, high probability");
    expect(SCL_WORDS[4]).toBe("vegetation");
  });
});
