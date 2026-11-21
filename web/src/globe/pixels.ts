// Reading a tile's pixels exactly as they are in the file: no colour management and no premultiplied alpha, either
// of which would change the bytes that encode an elevation or a colormap value. Shared by the terrain (Terrarium
// heights) and the value readout (GIBS colormaps).

import { TILE_PX } from "./terrainMath";

/** One fetched image tile as RGBA bytes, row by row from the top left. */
export async function decodeRgba(blob: Blob, size: number = TILE_PX): Promise<Uint8ClampedArray> {
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  try {
    const canvas = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(size, size) : Object.assign(document.createElement("canvas"), { width: size, height: size });
    const g = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!g) throw new Error("no 2D canvas to read tile pixels");
    g.drawImage(bitmap, 0, 0, size, size);
    return g.getImageData(0, 0, size, size).data;
  } finally {
    bitmap.close();
  }
}

/** Fetch options for a third-party tile read in script: no cookies, no referrer, CORS required. */
export const TILE_FETCH: RequestInit = { mode: "cors", credentials: "omit", referrerPolicy: "no-referrer" };
