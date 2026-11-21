import { describe, expect, it } from "vitest";
import { stretch } from "./bands";
import { INFRARED_KEY, NDVI_RAMP, rampColour, rampCss, rampLut, type RampStop } from "./palette";

const STOPS: RampStop[] = [{ at: 0, rgb: [0, 0, 0] }, { at: 1, rgb: [200, 100, 0] }, { at: 3, rgb: [200, 100, 200] }];

describe("a colour ramp, shared by the key and the pixels", () => {
  it("gives each stop's own colour at the stop and blends between stops", () => {
    expect(rampColour(STOPS, 0)).toEqual([0, 0, 0]);
    expect(rampColour(STOPS, 1)).toEqual([200, 100, 0]);
    expect(rampColour(STOPS, 0.5)).toEqual([100, 50, 0]);
    expect(rampColour(STOPS, 2)).toEqual([200, 100, 100]);
  });

  it("holds the end colours beyond the ends", () => {
    expect(rampColour(STOPS, -5)).toEqual([0, 0, 0]);
    expect(rampColour(STOPS, 9)).toEqual([200, 100, 200]);
  });

  it("builds a lookup table that agrees with the ramp at every entry", () => {
    const lut = rampLut(STOPS, 7);
    expect(lut.length).toBe(21);
    for (let i = 0; i < 7; i++) expect([...lut.slice(i * 3, i * 3 + 3)]).toEqual(rampColour(STOPS, (i / 6) * 3));
  });

  it("draws the key as a CSS gradient with the stops at their own positions", () => {
    expect(rampCss(STOPS)).toBe("linear-gradient(to right, rgb(0, 0, 0) 0%, rgb(200, 100, 0) 33.3%, rgb(200, 100, 200) 100%)");
  });
});

describe("the vegetation ramp", () => {
  it("runs from water to dense leaves, with stops in order", () => {
    const ats = NDVI_RAMP.stops.map((s) => s.at);
    expect(ats).toEqual([...ats].sort((a, b) => a - b));
    expect(ats[0]).toBe(-0.2);
    expect(ats.at(-1)).toBe(0.9);
    expect(NDVI_RAMP.minLabel).toMatch(/water/i);
    expect(NDVI_RAMP.maxLabel).toMatch(/leaves/i);
  });

  it("reads water blue, bare ground brown and dense leaves green", () => {
    const [r, g, b] = rampColour(NDVI_RAMP.stops, -0.3);
    expect(b).toBeGreaterThan(r + 30);
    expect(b).toBeGreaterThan(g + 30);
    const [r2, g2, b2] = rampColour(NDVI_RAMP.stops, 0.1);
    expect(r2).toBeGreaterThan(b2 + 30);
    expect(r2).toBeGreaterThan(g2);
    const [r3, g3, b3] = rampColour(NDVI_RAMP.stops, 0.8);
    expect(g3).toBeGreaterThan(r3 + 30);
    expect(g3).toBeGreaterThan(b3 + 30);
  });
});

describe("the infrared key", () => {
  it("draws each swatch with the picture's own stretch of typical reflectances", () => {
    for (const k of INFRARED_KEY) expect(k.rgb).toEqual(k.reflectance.map(stretch));
    const word = (label: RegExp) => INFRARED_KEY.find((k) => label.test(k.label))!.rgb;
    const [vr, vg] = word(/vegetation/i);
    expect(vg).toBeGreaterThan(vr + 60);
    const [fr, , fb] = word(/fire/i);
    expect(fr).toBe(255);
    expect(fb).toBeLessThan(150);
    expect(Math.max(...word(/water/i))).toBeLessThan(60);
  });
});
