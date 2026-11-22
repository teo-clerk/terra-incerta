// What a chapter with a 10 m picture waits for before its time moves (fusion phase 6, stage 2): the visitor's yes
// (the same consent the card asks for, given once a visit), then the search for the pair of pictures, then, for the
// severity chapter, the count of the burned area. A gate, not a pause: the story's own play or pause is the
// visitor's, so Play cannot walk past the question, and a story the visitor paused does not start again by itself
// when the pictures arrive. A count that cannot start (the pictures lack the bands) is not waited for.

import type { Chapter } from "./format";

export type PictureGate = "consent" | "searching" | "measuring" | null;

type Picture = {
  asked: boolean;
  pair: "idle" | "searching" | "none" | "error" | "ready";
  burn: "idle" | "measuring" | "done" | "error";
  /** Whether both pictures carry the bands burn severity needs; without them its count never starts. */
  severity: boolean;
};

export function pictureGate(chapter: Pick<Chapter, "picture">, { asked, pair, burn, severity }: Picture): PictureGate {
  if (!chapter.picture) return null;
  if (!asked) return "consent";
  if (pair === "idle" || pair === "searching") return "searching";
  if (chapter.picture === "severity" && pair === "ready" && severity && (burn === "idle" || burn === "measuring")) return "measuring";
  return null;
}
