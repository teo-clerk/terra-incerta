// Each event in two plain sentences, from the feed's own numbers and nothing more; and what "See it from orbit"
// switches on to show it. A stranger reads what is happening; the numbers are there for whoever wants them.

import { ageText, formatDate, formatTime, daysBetween } from "../lib/format";
import { driftKm, latestReport } from "./track";
import type { EarthEvent } from "./types";

const DAY_MS = 86_400_000;
const KNOT_KMH = 1.852;
const ACRE_HA = 0.404_686;
const HA_M2 = 10_000;
/** VIIRS I-band fire pixels are 375 m across at the centre of the swath. */
const FIRE_PIXEL_M = 375;
const LEAD_STORM_DAYS = 3;
const LEAD_QUAKE_DAYS = 2;
const LEAD_QUAKE_MAGNITUDE = 6;

const number = (n: number): string => Math.round(n).toLocaleString("en-GB");

/** Eruption starts and weekly ice charts are dates; a storm fix at 00:00 UTC is a time like any other. */
function when(e: EarthEvent, at: number): string {
  const d = new Date(at);
  const dateOnly = (e.kind === "volcano" || e.kind === "ice") && at % DAY_MS === 0;
  return dateOnly ? `on ${formatDate(d)}` : `on ${formatDate(d)}, ${formatTime(d)} UTC`;
}

export const agoText = (at: number, now: number): string => `${ageText(daysBetween(new Date(at), new Date(now)))} ago`;

/** A fire set on purpose: EONET lists prescribed burns among its wildfires, by title. */
export const isPlannedBurn = (e: EarthEvent): boolean => e.kind === "fire" && /^prescribed/i.test(e.title);

export function kindWord(e: EarthEvent): string {
  switch (e.kind) {
    case "storm": return "Storm";
    case "fire": return isPlannedBurn(e) ? "Planned burn" : "Wildfire";
    case "ice": return /iceberg/i.test(e.title) ? "Iceberg" : "Sea and lake ice";
    case "volcano": return "Eruption";
    case "quake": return "Earthquake";
  }
}

/** A fire's latest reported area in hectares; null when the feed gave none (or 0, which means none). */
export function hectares(e: EarthEvent): number | null {
  const m = latestReport(e).magnitude;
  if (!m) return null;
  // An area of 0 is a report without one, not a fire of no size.
  if (m.value <= 0) return null;
  if (m.unit === "acres") return m.value * ACRE_HA;
  return m.unit === "hectare" || m.unit === "ha" ? m.value : null;
}

function stormWords(e: EarthEvent): string[] {
  const last = latestReport(e);
  const winds = last.magnitude?.unit === "kts"
    ? `, with sustained winds of ${number(last.magnitude.value)} knots (${number(last.magnitude.value * KNOT_KMH)} km/h)` : "";
  const track = e.reports.length > 1
    ? `Its track holds ${e.reports.length} reports since ${formatDate(new Date(e.reports[0].at))}, about ${number(driftKm(e.reports))} km: drag the clock to watch it move.`
    : "One report so far, so no track yet.";
  return [`${e.title} was last reported ${when(e, last.at)}${winds}.`, track];
}

function fireWords(e: EarthEvent): string[] {
  const ha = hectares(e);
  const m = latestReport(e).magnitude;
  const area = ha === null || !m ? "" : m.unit === "acres" ? `, covering ${number(m.value)} acres (${number(ha)} ha)` : `, covering ${number(ha)} ha`;
  const what = kindWord(e) === "Planned burn" ? "A planned burn, set on purpose to clear dead undergrowth," : "A wildfire";
  const pixels = ha === null ? null : (ha * HA_M2) / FIRE_PIXEL_M ** 2;
  const seen = pixels === null ? "If it is burning when NOAA-20 passes, the Active fires layer marks the hot pixels, each at least 375 m across."
    : pixels < 1 ? "It is smaller than one 375 m pixel of the Active fires layer, so it shows only if it burns hot when NOAA-20 passes."
      : `If it is burning when NOAA-20 passes, the Active fires layer marks the pixels still alight; the whole area is about ${number(pixels)} pixels' worth of ground, each at least 375 m across.`;
  return [`${what} reported ${when(e, latestReport(e).at)}${area}.`, seen];
}

function iceWords(e: EarthEvent): string[] {
  const drift = e.reports.length > 1
    ? `It has drifted about ${number(driftKm(e.reports))} km in ${e.reports.length} reports since ${formatDate(new Date(e.reports[0].at))}.`
    : "One report so far, so no drift yet.";
  const named = /^Iceberg [A-D]\d/.test(e.title)
    ? " Antarctic icebergs are named for the quarter of the continent they broke from (A to D), then numbered." : "";
  return [`${e.title} was last reported ${when(e, latestReport(e).at)}.`, drift + named];
}

function volcanoWords(e: EarthEvent): string[] {
  const [name, ...where] = e.title.split(", ");
  const place = where.length ? `${name} (${where.join(", ")})` : name;
  const lister = e.sources.some((s) => s.name.startsWith("Smithsonian")) || e.sources.length === 0
    ? "The Smithsonian Global Volcanism Program lists" : `${e.sources[0].name} lists`;
  return [
    `${lister} ${place} as erupting since ${formatDate(new Date(e.reports[0].at))}.`,
    "An eruption can be lava, ash or gas: hot lava shows on the Active fires layer, an ash plume in true colour when the sky is clear.",
  ];
}

function quakeWords(e: EarthEvent): string[] {
  const last = latestReport(e);
  const place = e.title.replace(/^M [\d.]+, /, "");
  const depth = e.depthKm === null ? "" : ` ${number(Math.max(0, e.depthKm))} km deep`;
  const flag = e.tsunami ? " USGS flags it as a large quake in an ocean region, which is not a tsunami warning." : "";
  return [
    `A magnitude ${last.magnitude?.value.toFixed(1) ?? "?"} earthquake${depth}, ${place}, ${when(e, last.at)}.${flag}`,
    "A photo shows nothing: the ground moves by centimetres. Radar satellites such as Sentinel-1 measure that by comparing two passes over the same ground.",
  ];
}

export function plainWords(e: EarthEvent): string[] {
  switch (e.kind) {
    case "storm": return stormWords(e);
    case "fire": return fireWords(e);
    case "ice": return iceWords(e);
    case "volcano": return volcanoWords(e);
    case "quake": return quakeWords(e);
  }
}

export interface OrbitPlan {
  /** Layer ids to switch on (only those the page has). */
  layers: string[];
  /** The time to set the clock to: early afternoon there on the day of the last report (yesterday for an eruption
   * still going on), when the daily pictures were taken and the sun is up; a quake's own moment. */
  at: number;
  heightM: number;
}

const PLAN: Record<EarthEvent["kind"], { layers: string[]; heightM: number }> = {
  storm: { layers: ["viirs_true_colour", "rain_rate"], heightM: 3_000_000 },
  // The VIIRS pictures fade out below 1,400 km (min_view_km 700): fly no lower.
  fire: { layers: ["viirs_false_colour", "viirs_fires"], heightM: 1_800_000 },
  ice: { layers: ["viirs_true_colour"], heightM: 1_800_000 },
  volcano: { layers: ["viirs_false_colour", "viirs_fires"], heightM: 1_800_000 },
  quake: { layers: [], heightM: 2_400_000 },
};

const LAYER_WORDS: Record<string, string> = {
  viirs_true_colour: "true colour", viirs_false_colour: "false colour", viirs_fires: "active fires", rain_rate: "rain", sea_ice: "sea ice",
};

/** What "See it from orbit" will do, said before it is pressed: nothing on the globe changes unannounced. */
export function seeSentence(e: EarthEvent, plan: OrbitPlan): string {
  if (e.kind === "quake") return "Flies there and sets the clock to the moment it struck.";
  const words = plan.layers.map((id) => LAYER_WORDS[id] ?? id);
  const layers = words.length ? `switches on ${words.join(" and ")}, ` : "";
  const at = new Date(plan.at);
  return `Flies there, ${layers}and sets the clock to ${formatDate(at)}, ${formatTime(at)} UTC, early afternoon there, when the daily pictures are taken (paused).`;
}

export function orbitPlan(e: EarthEvent, available: ReadonlySet<string>, now: number): OrbitPlan {
  const plan = PLAN[e.kind];
  const last = latestReport(e);
  if (e.kind === "quake") return { layers: [], at: last.at, heightM: plan.heightM };
  // The last report's day there, or the day before if that afternoon has not come yet (or, for an eruption still
  // going on, the newest whole day): never a time ahead of now.
  const day = dayStart(e.kind === "volcano" ? now - DAY_MS : last.at);
  const picture = pictureTime(day, last.lon);
  const at = picture <= now ? picture : pictureTime(day - DAY_MS, last.lon);
  return { layers: plan.layers.filter((id) => available.has(id)), at, heightM: plan.heightM };
}

/** NOAA-20 crosses the equator northbound at about 13:30 local solar time: the daily VIIRS pictures of any place
 * are taken in early afternoon there. */
const PICTURE_LOCAL_HOUR = 13.5;
const MINUTES_A_DAY = 1440;

/** Early afternoon at a longitude, on the given UTC day (kept inside that day, so the daily layers show it). */
export function pictureTime(utcDayStart: number, lon: number): number {
  const hours = (((PICTURE_LOCAL_HOUR - lon / 15) % 24) + 24) % 24;
  return utcDayStart + Math.min(MINUTES_A_DAY - 1, Math.round(hours * 60)) * 60_000;
}

const dayStart = (ms: number): number => ms - (((ms % DAY_MS) + DAY_MS) % DAY_MS);

/** One short line for the landing invitation: the strength and how recent. */
export function leadLine(e: EarthEvent, now: number): string {
  const last = latestReport(e);
  const ago = agoText(last.at, now);
  if (e.kind === "storm" && last.magnitude?.unit === "kts") return `Sustained winds of ${number(last.magnitude.value)} knots, last reported ${ago}.`;
  if (e.kind === "quake" && last.magnitude) return `Magnitude ${last.magnitude.value.toFixed(1)}, ${ago}.`;
  return `Last reported ${ago}.`;
}

/** The event worth pointing a first-time visitor at: the strongest storm of the last three days, else a strong
 * recent quake, else none (the landing invitation then offers a fire or a place worth a look instead). */
export function leadEvent(events: readonly EarthEvent[], now: number): EarthEvent | null {
  const recent = (e: EarthEvent, days: number) => now - latestReport(e).at <= days * DAY_MS && latestReport(e).at <= now;
  const strength = (e: EarthEvent) => latestReport(e).magnitude?.value ?? 0;
  const storms = events.filter((e) => e.kind === "storm" && recent(e, LEAD_STORM_DAYS)).sort((a, b) => strength(b) - strength(a));
  if (storms.length) return storms[0];
  const quakes = events.filter((e) => e.kind === "quake" && recent(e, LEAD_QUAKE_DAYS) && strength(e) >= LEAD_QUAKE_MAGNITUDE)
    .sort((a, b) => strength(b) - strength(a));
  return quakes[0] ?? null;
}
