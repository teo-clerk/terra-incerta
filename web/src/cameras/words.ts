// A road camera's words (fusion phase 8, stage 2): its road and place as its station's name gives them, its views
// numbered (Digitraffic's list does not name them), and when its picture was taken, as the server says.

import { ageSentence } from "../feeds/state";
import type { Camera } from "./file";

/** Older than this, a road camera's picture says so first: it is meant to show the road as it is. */
export const OLD_PICTURE_MS = 3_600_000;

export const cameraTitle = (c: Pick<Camera, "name" | "road">): string => (c.road === null ? c.name : `Road ${c.road}, ${c.name}`);

export const viewLabel = (i: number, n: number): string => (n === 1 ? "The camera's view" : `View ${i + 1} of ${n}`);

/** "Taken at 03:04 UTC, 5 minutes ago, as Digitraffic's server says." */
export function takenWords(takenMs: number | null, now: Date): string {
  if (takenMs === null) return "Digitraffic's server did not say when this picture was taken.";
  const age = ageSentence(new Date(takenMs), now).replace(/^as of /, "");
  return now.getTime() - takenMs > OLD_PICTURE_MS
    ? `An old picture: taken at ${age}, as Digitraffic's server says. The camera may be stopped.`
    : `Taken at ${age}, as Digitraffic's server says.`;
}

export function nearbyWords({ camera, km }: { camera: Camera; km: number }): string {
  const far = km < 1 ? "under 1 km" : `${Math.round(km)} km`;
  return `Road camera ${far} away: ${cameraTitle(camera)}.`;
}
