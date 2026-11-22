// Which stars go on which face of the sky box, where, and how large: the catalogue's J2000 directions are moved to the
// mean equator and equinox of the date (the box turns with the TEME frame), and each dot's size in CSS pixels on
// screen becomes face pixels. A dot near a face's edge is placed on the neighbouring face too.

import type { DeviceHints } from "../sentinel2/budget";
import { FACES, type Face, facePixel, onFace } from "./cubeFace";
import { applyMatrix, precessionMatrix } from "./precession";
import type { Star, Vec3 } from "./stars";

export interface PlacedStar {
  x: number;
  y: number;
  /** Gaussian σ in face pixels. */
  sigma: number;
  alpha: number;
  rgb: Vec3;
}

/** A dot's reach past its centre: three σ and a pixel. */
const reach = (sigma: number) => 3 * sigma + 1;

export function placeStars(stars: readonly Star[], atMs: number, size: number, pxScale: number): Record<Face, PlacedStar[]> {
  const out = Object.fromEntries(FACES.map((f) => [f, [] as PlacedStar[]])) as Record<Face, PlacedStar[]>;
  const toDate = precessionMatrix(atMs);
  for (const star of stars) {
    const d = applyMatrix(toDate, star.dir);
    const sigma = star.sigmaPx * pxScale;
    const margin = reach(sigma);
    const own = facePixel(d, size);
    const dot = { sigma, alpha: star.alpha, rgb: star.rgb };
    out[own.face].push({ x: own.x, y: own.y, ...dot });
    const nearEdge = own.x < margin || own.y < margin || own.x > size - margin || own.y > size - margin;
    if (!nearEdge) continue;
    for (const face of FACES) {
      if (face === own.face) continue;
      const p = onFace(d, face, size);
      if (p && p.x > -margin && p.y > -margin && p.x < size + margin && p.y < size + margin) out[face].push({ ...p, ...dot });
    }
  }
  return out;
}

/** 2048 px faces keep stars sharp at the default view; a phone, a touch screen, a low-memory device or Save-Data gets
 * 1024 (six 2048 px faces are 100 MB of texture). */
export function skyFaceSize(hints: DeviceHints, narrow: boolean): 1024 | 2048 {
  const small = narrow || hints.coarsePointer || hints.saveData || (hints.deviceMemoryGb !== null && hints.deviceMemoryGb <= 4);
  return small ? 1024 : 2048;
}

/** Face pixels per CSS pixel on screen: Cesium's field of view spans the wider side of the canvas, and a face spans a
 * quarter turn. */
export function starScale(fovRad: number, widthCss: number, heightCss: number, size: number): number {
  return fovRad / Math.max(widthCss, heightCss) / (Math.PI / 2 / size);
}
