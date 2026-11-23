// Street photos in words (fusion phase 8, stage 3): what the press sends, what was found, and each photo's when, how
// far, which way and whose.

import type { Found, StreetPhoto } from "./search";
import { REACH_M } from "./search";

export const PRESS_WORDS = `Finding street photos sends this point to Panoramax's catalogue (api.panoramax.xyz), which sees it, with ${REACH_M} m around it, and your IP address. For each photo shown, IGN's picture storage sees your IP address and which photo.`;
export const ASKING_WORDS = "Asking Panoramax's catalogue for street photos of this point…";

const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const headingWords = (deg: number): string => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

export const distanceWords = (m: number): string => (m < 1 ? "under 1 m" : `${Math.round(m)} m`);

const dayOf = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const timeOf = (ms: number) => new Date(ms).toISOString().slice(11, 16);

export const takenDay = (ms: number | null): string => (ms === null ? "Date not given" : dayOf(ms));

export function foundWords(f: Found): string {
  if (f.total === 0) return `No street photos found within ${REACH_M} m of this point.`;
  const n = f.shown.length + f.listed.length;
  const head = `${plural(n, "street photo", "street photos")} within ${REACH_M} m${n > 1 ? ", one from each pass" : ""}`;
  if (f.listed.length === 0) return `${head}.`;
  if (f.shown.length === 0) return `${head}, given as ${n === 1 ? "a link" : "links"} only.`;
  return `${head}: ${f.shown.length} shown here, ${plural(f.listed.length, "given as a link only", "given as links only")}.`;
}

export function photoWords(p: StreetPhoto): string {
  const when = p.takenMs === null ? "Time not given" : `Taken on ${dayOf(p.takenMs)} at ${timeOf(p.takenMs)} UTC`;
  const where = `${distanceWords(p.distanceM)} from the point`;
  if (p.is360) return `${when}, ${where}. A 360° photo, shown flat.`;
  return p.headingDeg === null ? `${when}, ${where}.` : `${when}, ${where}, looking ${headingWords(p.headingDeg)}.`;
}

export function authorsWords(authors: string[], more: number): string {
  const names = more > 0 ? [...authors, plural(more, "other", "others")] : authors;
  if (names.length === 0) return "Author not given";
  return `By ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`}`;
}

/** A thumbnail's caption: its day and distance, the first words of its button's name too (Label in Name). */
export const thumbCaption = (p: StreetPhoto): string => `${takenDay(p.takenMs)}, ${distanceWords(p.distanceM)} away`;

export const photoAlt = (p: StreetPhoto, i: number, n: number): string => `${thumbCaption(p)}. Street photo ${i + 1} of ${n}.`;
