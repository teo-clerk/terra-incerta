// The close-up detail (Esri World Imagery): sharper pictures that take over from the Sentinel-2 mosaic as the camera
// comes close, and only over it. Kept free of Cesium so the rules can be tested on their own.

import { isOnView } from "../layers/choice";
import type { Layer } from "../lib/types";
import { viewFade } from "./closeIn";

/** The registry rows of the close-up and of the picture it is the close-up of. */
export const DETAIL_LAYER = "esri_world_imagery";
export const DETAIL_BASE = "s2_cloudless_2016";

/** Camera height (km) below which the close-up is whole; it fades in from twice this height, and above that none of
 * it is asked for. On a window about 1,900 pixels wide, one screen pixel covers the mosaic's native 10 m from about
 * 16 km up, and its deepest tile's 4.8 m (zoom 15, at the equator) from about 8 km: lower, the mosaic only stretches. */
export const DETAIL_FULL_KM = 8;

/** How much of the close-up the height alone lets in: none from twice ``DETAIL_FULL_KM`` up, all of it below. */
export const detailFade = (heightKm: number): number => 1 - viewFade(DETAIL_FULL_KM, heightKm);

export type DetailLook = { enabled: Readonly<Record<string, boolean>>; opacity: Readonly<Record<string, number>>; heightKm: number };

/** How strongly the close-up is drawn, 0 to 1 (its own opacity aside): nothing unless its switch is on and the mosaic
 * is the picture on view; then as much as the height lets in, dimmed with the mosaic. */
export function detailStrength(layers: readonly Layer[], look: DetailLook): number {
  const base = layers.find((l) => l.id === DETAIL_BASE);
  const closeUp = layers.find((l) => l.id === DETAIL_LAYER);
  const alphaOf = (l: Layer) => look.opacity[l.id] ?? l.opacity;
  // Slid to nothing it is as good as off: a layer shown at no opacity is still asked for and credited.
  if (!base || !closeUp || !look.enabled[DETAIL_LAYER] || alphaOf(closeUp) <= 0) return 0;
  const showing = (l: Layer) => viewFade(l.min_view_km, look.heightKm) > 0 && alphaOf(l) > 0;
  return isOnView(layers, look.enabled, DETAIL_BASE, DETAIL_LAYER, showing) ? detailFade(look.heightKm) * alphaOf(base) : 0;
}

/** Whether the close-up, not the mosaic, is the picture mostly on view: what the plate names. ``strength`` is
 * detailStrength's and ``opacity`` the close-up's own. */
export const detailLeads = (strength: number, heightKm: number, opacity: number): boolean =>
  strength > 0 && detailFade(heightKm) * opacity >= 0.5;
