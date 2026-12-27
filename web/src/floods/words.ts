// The flood extents' words: when an area was imaged and how long ago (by the wall clock, never the globe's), its
// hectares, what the list's status line says, and the credit Copernicus EMS asks for.

import { imagedWords } from "../families/familySpans";
import { ageSentence, feedState, isSameDay } from "../feeds/state";
import { formatDate, formatTime } from "../lib/format";
import { floodShownAt, type Flood, type FloodArea } from "./flood";

export const CREDIT_WORDS = "Copernicus Emergency Management Service (© European Union)";
export const CAVEAT = "Operational reference extent mapped by EMS from imagery, not a live measurement.";
export const MOVED_CAVEAT = "The water may have gone or moved since.";

const HOUR_MS = 3_600_000;
/** The job checks the mirror once a day. */
const CHECKED_EVERY_MS = 24 * HOUR_MS;
/** The mirror says it follows EMS daily; it is built again only when a map changed, so a few quiet days are ordinary. */
const MIRROR_QUIET_MS = 7 * 24 * HOUR_MS;
/** Below this many hectares one decimal is kept. */
const DECIMAL_BELOW_HA = 10;

export const areaTitle = (f: FloodArea): string => f.aoi_name ?? `Area ${f.aoi}`;

export function ageWords(imagedMs: number, nowMs: number): string {
  const hours = Math.floor(Math.max(0, nowMs - imagedMs) / HOUR_MS);
  if (hours < 1) return "under an hour old";
  if (hours < 48) return `${hours} hour${hours === 1 ? "" : "s"} old`;
  return `${Math.floor(hours / 24)} days old`;
}

export function hectareWords(ha: number): string {
  if (ha < 0.1) return "under 0.1 ha";
  return `${ha.toLocaleString("en-GB", { maximumFractionDigits: ha < DECIMAL_BELOW_HA ? 1 : 0 })} ha`;
}

/** A list of countries is the activation's, not the area's: with several, it says so. */
export const countryWords = (countries: readonly string[]): string =>
  countries.length > 1 ? `activation over ${countries.join(", ")}` : countries[0] ?? "";

const moment = (d: Date) => `${formatDate(d)}, ${formatTime(d)} UTC`;

function imageWords(f: Flood): string {
  const to = new Date(f.imagedMs);
  if (f.imagedFromMs === null) return `an image of ${moment(to)}`;
  const from = new Date(f.imagedFromMs);
  return isSameDay(from, to) ? `images of ${formatDate(to)}, ${formatTime(from)} to ${formatTime(to)} UTC` : `images of ${moment(from)} to ${moment(to)}`;
}

export function imageDates(f: Flood): string {
  const to = formatDate(new Date(f.imagedMs));
  const from = f.imagedFromMs === null ? to : formatDate(new Date(f.imagedFromMs));
  return from === to ? to : `${from} to ${to}`;
}

export const floodSummary = (f: Flood, nowMs: number): string =>
  `Mapped from ${imageWords(f)}, ${ageWords(f.imagedMs, nowMs)}: ${hectareWords(f.mapped_ha)} of flooded area.`;

export const productWords = (f: FloodArea): string => (f.monitoring === 0 ? "Delineation" : `Delineation, monitoring ${f.monitoring}`);

/** The share of the mapped area that is drawn; over 1 when the simplified outlines take in more than was mapped. */
export const drawnShare = (f: FloodArea): number => (f.mapped_ha > 0 ? f.drawn_ha / f.mapped_ha : 1);
/** Up to this share the gain is the outlines' own give and take, said as all of the area. */
const ALL_OF_IT = 1.05;
/** Below this share the card says why less is drawn. */
const SAID_BELOW = 0.9;
const offBy = (metres: number) => (metres < 1000 ? `${metres} m` : `${(metres / 1000).toFixed(1)} km`);
export function drawnWords(f: FloodArea): string {
  const share = drawnShare(f);
  if (share > ALL_OF_IT) return `${Math.round((share - 1) * 100)} % more than the mapped area: simplified outlines, off by up to ${offBy(f.within_m)}, take in small dry gaps`;
  return `${Math.floor(Math.min(1, share) * 100)} % of the mapped area; outlines simplified, off by up to ${offBy(f.within_m)}`;
}

/** Why clearly less is drawn than was mapped, or null when it is not. */
export function shortWords(f: FloodArea): string | null {
  if (drawnShare(f) >= SAID_BELOW) return null;
  return f.polygons.length < f.patches ? "Smaller patches are left out of this drawing, so it shows less than EMS mapped." : "Its simplified outlines cover less than EMS mapped.";
}

/** What an open card says when the globe's clock is outside the time its extent is drawn for. */
export const notDrawnWords = (f: Flood, trueAt: Date, at: Date): string | null => (floodShownAt(f, trueAt.getTime(), at.getTime()) ? null
  : "Not drawn at the clock's time: an extent is drawn from its image's time until 90 days after it, and none once the clock is more than 7 days past the last check of the source.");

export const LATE_WORDS = "This check is over two days old: newer maps may be missing.";
export const isLate = (trueAt: Date, now: Date): boolean => feedState({ trueAt, partial: [] }, now, { everyMs: CHECKED_EVERY_MS }) === "stale";


export const laterWords = (later: NonNullable<FloodArea["later"]>): string =>
  `A later ${later.type === "GRA" ? "grading" : "first estimate"} map (image of ${formatDate(new Date(later.imaged))}) also covers this area; only delineations are drawn here.`;

/** EMS's own form of credit for one map. */
export const emsCredit = (f: FloodArea): string =>
  `Copernicus Emergency Management Service (© ${f.year} European Union), [${f.activation}] ${f.aoi_name ? `${f.aoi_name} ` : ""}(AOI${String(f.aoi).padStart(2, "0")}): Delineation Map`;

/** Only ever built from an activation code the guard has matched. */
export const activationUrl = (activation: string): string => `https://mapping.emergency.copernicus.eu/activations/${activation}/`;

export interface FloodFacts {
  floods: readonly Flood[];
  /** How many are drawn at the clock's time. */
  shown: number;
  trueAt: Date;
  mirrorBuilt: Date;
  receded: number;
  partial: readonly string[];
}

function mirrorSentence({ mirrorBuilt }: FloodFacts, now: Date): string {
  const quiet = now.getTime() - mirrorBuilt.getTime() > MIRROR_QUIET_MS;
  return `The mirror was last built on ${formatDate(mirrorBuilt)}${quiet ? ", over a week ago: nothing newer has reached it, so newer maps may be missing" : ""}.`;
}

function drawnSentence({ floods, shown, trueAt }: FloodFacts, now: Date): string {
  const age = ageSentence(trueAt, now);
  if (shown > 0) return `${shown} drawn at the clock's time; checked ${age}.`;
  if (floods.length === 0) return `None drawn: the newest check found no flood extent from the last 90 days that can be drawn. Checked ${age}.`;
  return `None drawn at the clock's time: the file holds flood extents imaged ${imagedWords(floods.map((f) => f.imagedMs))}, `
    + `each drawn for 90 days from its image, and none once the clock is more than 7 days past the check. Checked ${age}.`;
}

export function floodStatus(facts: FloodFacts, now: Date): string {
  const { trueAt, receded, partial } = facts;
  return [
    drawnSentence(facts, now),
    mirrorSentence(facts, now),
    receded > 0 && `In ${receded} more area${receded === 1 ? "" : "s"} the newest delineation maps no flood, so none is drawn.`,
    partial.length > 0 && `Missing from the file: ${partial.join("; ")}.`,
    isLate(trueAt, now) && LATE_WORDS,
  ].filter(Boolean).join(" ");
}
