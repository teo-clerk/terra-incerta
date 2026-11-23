// A road camera's newest picture (fusion phase 8, stage 2), asked of Digitraffic when its card opens, as the privacy
// review in docs/plans/2026-11-fusion-phase8.md sets out: no cookie, no referrer, nothing kept in the browser's cache,
// a size cap enforced while the body arrives, and a JPEG or nothing. The time it was taken is the server's word
// (Last-Modified), read with care. It carries no header of its own, so it is a CORS simple request: the picture host's
// GET answers with access-control-allow-origin *, but its OPTIONS preflight fails (seen 2026-11-23), so a header such as
// Digitraffic-User, which would force a preflight, leaves the card with no picture.

import { readCappedBytes } from "../ships/request";
import { pictureUrl } from "./file";

/** Digitraffic's pictures are about 260 kB; this is four times that. */
export const MAX_PICTURE_BYTES = 1024 * 1024;
/** Older than this, a Last-Modified is not believed (the cameras began in 2001). */
const OLDEST_MS = Date.parse("2000-01-01T00:00:00Z");

export interface Picture {
  blob: Blob;
  /** When the server says it was taken; null when it does not say, or says something unbelievable. */
  takenMs: number | null;
}

/** The server's Last-Modified as a time: none if missing or unreadable or before 2000; a time ahead of now is now. */
export function takenAt(lastModified: string | null, nowMs: number): number | null {
  if (!lastModified) return null;
  const ms = Date.parse(lastModified);
  if (!Number.isFinite(ms) || ms < OLDEST_MS) return null;
  return Math.min(ms, nowMs);
}

export async function fetchPicture(viewId: string, signal: AbortSignal): Promise<Picture> {
  const url = pictureUrl(viewId);
  if (url === null) throw new Error("Not a camera's view.");
  const response = await fetch(url, {
    signal, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", redirect: "error",
  });
  if (!response.ok) throw new Error(`Digitraffic answered ${response.status}.`);
  if (!(response.headers.get("content-type") ?? "").toLowerCase().startsWith("image/jpeg")) throw new Error("The picture is not a JPEG.");
  const bytes = await readCappedBytes(response, MAX_PICTURE_BYTES);
  if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new Error("The picture is not a JPEG.");
  return { blob: new Blob([bytes], { type: "image/jpeg" }), takenMs: takenAt(response.headers.get("last-modified"), Date.now()) };
}
