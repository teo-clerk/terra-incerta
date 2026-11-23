// A shown street photo's picture (fusion phase 8, stage 3): its thumbnail, or its screen-sized picture once opened,
// asked of the instance's picture host only at an address the allow-list lays out (instances.ts), checked again here.
// No cookie, no referrer, nothing kept in the browser's cache, a cap while it arrives, a JPEG or nothing. The
// full-size picture is never asked for.

import { readAtMost, startsLikeJpeg } from "../lib/http";
import { isShownPicture } from "./instances";

/** IGN's thumbnails are about 30 kB. */
export const MAX_THUMB_BYTES = 256 * 1024;
/** Its screen-sized pictures, 360° ones included, are well under this. */
export const MAX_SD_BYTES = 3 * 1024 * 1024;

export interface PhotoPicture { blob: Blob }

export async function fetchPhotoPicture(url: string, signal: AbortSignal): Promise<PhotoPicture> {
  if (!isShownPicture(url)) throw new Error("Not a picture this site shows.");
  const max = url.endsWith("/thumb.jpg") ? MAX_THUMB_BYTES : MAX_SD_BYTES;
  // A redirect is refused: after one, CSP stops checking the path, so /derivates/ would no longer hold.
  const response = await fetch(url, { signal, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", redirect: "error" });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`The photo's host answered ${response.status}.`);
  }
  if (!(response.headers.get("content-type") ?? "").toLowerCase().startsWith("image/jpeg")) {
    await response.body?.cancel();
    throw new Error("The picture is not a JPEG.");
  }
  const bytes = await readAtMost(response, max, "The picture");
  if (!startsLikeJpeg(bytes)) throw new Error("The picture is not a JPEG.");
  return { blob: new Blob([bytes.slice()], { type: "image/jpeg" }) };
}
