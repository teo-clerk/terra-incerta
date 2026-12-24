import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lightingFadeFor, MAX_PIXEL_RATIO, NIGHT_LIGHTS_MIN_VIEW_KM, resolutionScaleFor, viewFade } from "./closeIn";

const EQUATOR_M = 6_378_137;
/** Cesium's own blend of the night shading, with distances from Earth's centre (GlobeFS.glsl). */
const shaderFade = (fade: { out: number; in: number }, heightKm: number) =>
  Math.min(1, Math.max(0, (EQUATOR_M + heightKm * 1000 - fade.out) / (fade.in - fade.out)));

describe("drawing the globe at the screen's own density", () => {
  it("draws one canvas pixel per screen pixel up to one and a half per CSS pixel, and no more", () => {
    expect(resolutionScaleFor(1)).toBe(1);
    expect(resolutionScaleFor(1.25)).toBe(1);
    expect(resolutionScaleFor(1.5)).toBe(1);
    for (const dpr of [2, 3]) expect(resolutionScaleFor(dpr) * dpr).toBeCloseTo(MAX_PIXEL_RATIO);
    expect(resolutionScaleFor(2.75, 1) * 2.75).toBeCloseTo(1); // a phone's globe on the move
    expect(resolutionScaleFor(0)).toBe(1); // a browser that reports nothing
  });
});

describe("coming close to the night side", () => {
  it("fades the city lights out where their 500 m pixels would be stretched, from the registry's own height", () => {
    const registry = JSON.parse(readFileSync("public/data/layers.json", "utf8")) as { layers: { id: string; min_view_km?: number }[] };
    expect(registry.layers.find((l) => l.id === "black_marble_night")?.min_view_km).toBe(NIGHT_LIGHTS_MIN_VIEW_KM);
    expect(viewFade(NIGHT_LIGHTS_MIN_VIEW_KM, 2 * NIGHT_LIGHTS_MIN_VIEW_KM)).toBe(1);
    expect(viewFade(NIGHT_LIGHTS_MIN_VIEW_KM, NIGHT_LIGHTS_MIN_VIEW_KM)).toBe(0);
  });

  it("lights the ground over the same heights the lights fade, so a close view is never a black screen", () => {
    const fade = lightingFadeFor(NIGHT_LIGHTS_MIN_VIEW_KM);
    for (const heightKm of [100, 350, 500, 700, 850, 20_000]) {
      expect(shaderFade(fade, heightKm)).toBeCloseTo(viewFade(NIGHT_LIGHTS_MIN_VIEW_KM, heightKm), 6);
    }
  });

  it("keeps the Nile at night (seen from about 750 km) fully dark with its lights on", () => {
    const nileHeightKm = 850 * Math.sin((62 * Math.PI) / 180);
    expect(viewFade(NIGHT_LIGHTS_MIN_VIEW_KM, nileHeightKm)).toBe(1);
    expect(shaderFade(lightingFadeFor(NIGHT_LIGHTS_MIN_VIEW_KM), nileHeightKm)).toBe(1);
  });
});
