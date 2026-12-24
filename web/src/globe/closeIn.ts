// What changes as the camera comes close: how sharply the globe is drawn, which coarse layers step aside, and when the
// night side's darkness lifts. Kept free of Cesium so the rules can be tested on their own.

/** The most canvas pixels drawn per CSS pixel. Measured on a 2x screen over Barcelona (2026-11-16): at 1.5 the
 * picture's edges are as sharp as at 2 (Cesium chooses tile detail per CSS pixel, so the extra pixels sharpen only
 * labels and lines), while the median frame stays at 17 to 20 ms against 21 to 25 ms at 2; at 1, the browser
 * stretches the whole globe. */
export const MAX_PIXEL_RATIO = 1.5;

/** Cesium's ``resolutionScale`` for a screen's device pixel ratio, with the browser's recommended resolution off:
 * the canvas is then drawn at ``dpr × scale`` pixels per CSS pixel. */
export function resolutionScaleFor(dpr: number, most = MAX_PIXEL_RATIO): number {
  return dpr > most ? most / dpr : 1;
}

/** How visible a layer with ``min_view_km`` is at a camera height: 1 above twice that height, 0 below it. */
export function viewFade(minViewKm: number | null | undefined, heightKm: number): number {
  if (!minViewKm) return 1;
  return Math.min(1, Math.max(0, (heightKm - minViewKm) / minViewKm));
}

/** The city lights (500 m pixels, tiles to zoom 8) fade out below twice this height and are gone below it, before a
 * pixel of theirs covers more than about two of the screen's; the registry's ``min_view_km`` for them says the same,
 * and a test holds the two together. */
export const NIGHT_LIGHTS_MIN_VIEW_KM = 350;

/** Cesium's equatorial radius: its lighting fade distances are measured from Earth's centre. */
const EQUATOR_M = 6_378_137;

/** The globe's lighting fade distances (from Earth's centre) that lift the night's darkness over the same heights the
 * city lights fade out: fully night-shaded above twice ``minViewKm``, fully lit below ``minViewKm``. Below that, a
 * place at night shows the 10 m mosaic as by day rather than a black screen; the clock still says it is night. */
export function lightingFadeFor(minViewKm: number): { out: number; in: number } {
  return { out: EQUATOR_M + minViewKm * 1000, in: EQUATOR_M + 2 * minViewKm * 1000 };
}
