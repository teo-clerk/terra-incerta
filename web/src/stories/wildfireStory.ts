// A wildfire's story, built from what the site already has about it (fusion phase 6): where and when NASA's event
// tracker first reported it, over that day's true colour; then the heat satellites detected within 10 km of it in
// the fire file's 24 hours. Stage 2 adds its 10 m chapters. Every sentence says where it comes from.

import { matchFire } from "../events/match";
import type { EarthEvent } from "../events/types";
import { satelliteWords, type Fire } from "../fires/fire";
import { formatDate, formatTime } from "../lib/format";
import type { Chapter, Story } from "./format";

export interface WildfireInputs {
  /** The fire detections file, or null if it could not be loaded (the heat chapter is then left out). */
  fires: { trueAt: Date; fires: readonly Fire[] } | null;
  /** The clock's window: a chapter's time stays inside it. */
  window: { startMs: number; stopMs: number } | null;
}

const TRUE_COLOUR = "viirs_true_colour";
/** The day's true colour is drawn whole only above twice its ``min_view_km`` (700 km: globe/closeIn.ts), and a
 * chapter that says "the picture is that day's Earth" must show it, not the mosaic it fades into. So the first chapter
 * looks on the land around the fire from 2,000 km, and the heat from 1,500 km, where the detections are a cluster. */
export const OVER_REGION_M = 2_000_000;
export const OVER_FIRE_M = 1_500_000;
const DOWN = { heading: 0, pitch: -90, roll: 0 };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function whereChapter(e: EarthEvent, window: WildfireInputs["window"]): Chapter {
  const first = e.reports[0];
  const shownMs = window ? Math.max(first.at, window.startMs) : first.at;
  const from = e.sources.length > 0 ? ` (from ${e.sources.map((s) => s.name).join(", ")})` : "";
  const picture = shownMs > first.at
    ? `The picture is the Earth on ${formatDate(new Date(shownMs))}, the earliest day the clock reaches, as VIIRS saw it, about 375 m a pixel.`
    : "The picture is that day's Earth as VIIRS saw it, about 375 m a pixel.";
  return {
    title: "Where it was first reported",
    text: `NASA's event tracker (EONET) first reported ${e.title} here on ${formatDate(new Date(first.at))}${from}. ${picture}`,
    camera: { lat: first.lat, lon: first.lon, alt: OVER_REGION_M, ...DOWN },
    clock: { atMs: shownMs },
    layers: [TRUE_COLOUR],
    source: ["eonet", TRUE_COLOUR],
    confidence: "reported",
    flightSec: 4,
    holdSec: 8,
  };
}

function heatChapter(e: EarthEvent, fires: NonNullable<WildfireInputs["fires"]>): Chapter {
  const latest = e.reports[e.reports.length - 1];
  const near = fires.fires.filter((f) => matchFire(f, [e]) === e.id);
  const detections = near.reduce((n, f) => n + f.detections, 0);
  const strongest = near.reduce((m, f) => Math.max(m, f.frpMax), 0);
  const seenBy = satelliteWords(near.reduce((bits, f) => bits | f.satellites, 0));
  const until = `In the 24 hours to ${formatTime(fires.trueAt)} UTC on ${formatDate(fires.trueAt)}, NASA FIRMS has`;
  const text = detections > 0
    ? `${until} ${plural(detections, "detection")} of heat within 10 km of the fire's latest report, by ${seenBy}; the strongest radiated ${Math.round(strongest)} MW.`
    : `${until} no detection of heat within 10 km of the fire's latest report: it may be out, burning too low for the sensors to see, or under cloud.`;
  return {
    title: "Heat seen from orbit",
    text,
    camera: { lat: latest.lat, lon: latest.lon, alt: OVER_FIRE_M, ...DOWN },
    clock: { atMs: fires.trueAt.getTime() },
    layers: [TRUE_COLOUR],
    families: ["fires"],
    source: ["fires", "eonet"],
    confidence: "measured",
    flightSec: 3,
    holdSec: 10,
  };
}

export function wildfireStory(e: EarthEvent, inputs: WildfireInputs): Story {
  const chapters = [whereChapter(e, inputs.window), ...(inputs.fires ? [heatChapter(e, inputs.fires)] : [])];
  const note = inputs.fires ? null : "The fire detections did not load, so the heat seen from orbit is left out.";
  return { id: `wildfire:${e.id}`, kind: "wildfire", title: e.title, chapters, note };
}
