// Which stars go on which face of the sky box, where, and how large: the catalogue's J2000 directions are moved to the
// mean equator and equinox of the date (the box turns with the TEME frame), and each dot's size in CSS pixels on
// screen becomes face pixels, allowing for the face's projection. A dot near a face's edge is placed on the
// neighbouring face too.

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

/** σ in face pixels at a point of a face, from σ at the face's mean scale (a quarter turn over ``size``). A face
 * pixel spans 2/size radians at the centre and less towards the edges, by 1 / (1 + u² + v²) along the radius, with
 * u and v the point's place from −1 to 1; so a dot keeps one size on screen wherever it falls. */
function sigmaAt(x: number, y: number, size: number, meanSigma: number): number {
  const u = (2 * x) / size - 1, v = (2 * y) / size - 1;
  return meanSigma * (Math.PI / 4) * (1 + u * u + v * v);
}

export function placeStars(stars: readonly Star[], atMs: number, size: number, pxScale: number): Record<Face, PlacedStar[]> {
  const out = Object.fromEntries(FACES.map((f) => [f, [] as PlacedStar[]])) as Record<Face, PlacedStar[]>;
  const toDate = precessionMatrix(atMs);
  for (const star of stars) {
    const d = applyMatrix(toDate, star.dir);
    const meanSigma = star.sigmaPx * pxScale;
    const own = facePixel(d, size);
    const sigma = sigmaAt(own.x, own.y, size, meanSigma);
    const margin = reach(sigma);
    out[own.face].push({ x: own.x, y: own.y, sigma, alpha: star.alpha, rgb: star.rgb });
    const nearEdge = own.x < margin || own.y < margin || own.x > size - margin || own.y > size - margin;
    if (!nearEdge) continue;
    for (const face of FACES) {
      if (face === own.face) continue;
      const p = onFace(d, face, size);
      if (p && p.x > -margin && p.y > -margin && p.x < size + margin && p.y < size + margin) {
        out[face].push({ ...p, sigma: sigmaAt(p.x, p.y, size, meanSigma), alpha: star.alpha, rgb: star.rgb });
      }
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

/** Face pixels per CSS pixel on screen at a face's mean scale: Cesium's field of view spans the wider side of the
 * canvas, and a face spans a quarter turn. A canvas not laid out yet (no size) gives 1, not an infinite dot. */
export function starScale(fovRad: number, widthCss: number, heightCss: number, size: number): number {
  const scale = fovRad / Math.max(widthCss, heightCss) / (Math.PI / 2 / size);
  return Number.isFinite(scale) && scale > 0 ? scale : 1;
}
