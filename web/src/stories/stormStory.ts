// A storm's story, built from what the site already has about it (fusion phase 6, stage 3): its track stepped point
// by point (NOAA's National Hurricane Center first, else GDACS), its forecast and cone in the uncertainty ink, its
// clouds at the newest frame if one of NASA's discs sees it well, and the wind around it. Without its record in the
// cyclone files it tells where NASA's event tracker last placed it, and says why the rest is missing.

import { classWords, positionAt, preferNhc, windWords, type Cyclone } from "../cyclones/cyclone";
import { matchStorm } from "../events/match";
import { greatCircleKm } from "../events/track";
import type { EarthEvent } from "../events/types";
import { ageText, formatDate, formatTime } from "../lib/format";
import { CLOUD_ROW, cloudDisc } from "./clouds";
import type { Chapter, Story } from "./format";

/** A box on the globe in degrees; ``east`` may pass 180° when it crosses the date line. */
export type GeoBox = { west: number; south: number; east: number; north: number };

export interface StormInputs {
  /** The cyclone files' storms, or null when they did not load. */
  cyclones: readonly Cyclone[] | null;
  /** The clock's window: a chapter's time stays inside it. */
  window: { startMs: number; stopMs: number } | null;
  nowMs: number;
  /** Where to look straight down on a box beside the story's panel on this screen (stories/cameraPose.ts). */
  frame: (box: GeoBox) => { lat: number; lon: number; alt: number };
  /** The registry's rows, for which cloud disc sees the storm (clouds.ts). */
  layers: Parameters<typeof cloudDisc>[2];
}

const DOWN = { heading: 0, pitch: -90, roll: 0 };
const HOUR_MS = 3_600_000;
/** The least a framed box spans, so two close positions are not looked at from a few kilometres. */
const MIN_SPAN_DEG = 8;
const PAD = 0.25;
/** The clouds and the wind are looked at over this much around the centre. */
const AROUND_DEG = 12;
const STEP_SEC = 0.6;

/** Longitude b moved by whole turns to within 180° of a. */
const near = (a: number, b: number) => b + 360 * Math.round((a - b) / 360);
const wrap = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** The box around points, longitudes unwrapped from the first so a track across 180° stays short, padded. */
function boxAround(points: readonly { lat: number; lon: number }[]): GeoBox {
  const lons = points.map((p) => near(points[0].lon, p.lon)), lats = points.map((p) => p.lat);
  const grow = (lo: number, hi: number) => {
    const span = Math.max(MIN_SPAN_DEG, (hi - lo) * (1 + 2 * PAD));
    const mid = (lo + hi) / 2;
    return [mid - span / 2, mid + span / 2];
  };
  const [west, east] = grow(Math.min(...lons), Math.max(...lons));
  const [south, north] = grow(Math.min(...lats), Math.max(...lats));
  return { west, east, south: clamp(south, -85, 85), north: clamp(north, -85, 85) };
}

const pose = (inputs: StormInputs, points: readonly { lat: number; lon: number }[]) => {
  const v = inputs.frame(boxAround(points));
  return { lat: v.lat, lon: wrap(v.lon), alt: v.alt, ...DOWN };
};

const inWindow = (w: StormInputs["window"], ms: number) => !w || (ms >= w.startMs && ms <= w.stopMs);
/** A moment moved into the clock's window, if it is outside. */
const within = (w: StormInputs["window"], ms: number) => (w ? clamp(ms, w.startMs, w.stopMs) : ms);
/** A title this long is cut in a sentence, so the chapter keeps to the story's 500 characters. */
const MAX_NAME = 120;
const at = (ms: number) => `${formatDate(new Date(ms))} at ${formatTime(new Date(ms))} UTC`;
const feedOf = (c: Cyclone) => (c.source === "NHC" ? "cyclones-nhc" : "cyclones-gdacs");
const whoOf = (c: Cyclone) => (c.source === "NHC" ? "NOAA's National Hurricane Center" : `${c.agency ?? "Its agency"}, through GDACS,`);
const ownerOf = (c: Cyclone) => (c.source === "NHC" ? "NOAA's National Hurricane Center's" : `${c.agency ?? "Its agency"}'s`);

/** The storm's record in the cyclone files: its name in the storm's title, its last position near the storm's (the
 * cards' own rule, events/match.ts), NOAA's National Hurricane Center's before GDACS's, then the nearest. */
export function cycloneFor(e: EarthEvent, cyclones: readonly Cyclone[]): Cyclone | null {
  const latest = e.reports[e.reports.length - 1];
  const lastOf = (c: Cyclone) => c.track.at(-1) ?? { lat: c.lat, lon: c.lon };
  const km = (c: Cyclone) => { const p = lastOf(c); return greatCircleKm({ at: 0, magnitude: null, lat: p.lat, lon: p.lon }, latest); };
  const matching = preferNhc(cyclones).filter((c) => matchStorm({ name: c.name, ...lastOf(c) }, [e]) === e.id)
    .sort((a, b) => Number(b.source === "NHC") - Number(a.source === "NHC") || km(a) - km(b));
  return matching[0] ?? null;
}

/** Its file's track has at most 80 points in strictly rising time (cyclone.ts checks it), so the steps keep to the
 * story's rules (format.ts) without thinning. */
function trackChapter(c: Cyclone, inputs: StormInputs): Chapter | null {
  const placed = c.trackMs.filter((t) => inWindow(inputs.window, t));
  if (placed.length < 2) return null;
  // From the second position: at the first there is one point and no line yet, so the chapter would open on nothing.
  const steps = placed.slice(1);
  const first = c.track[c.trackMs.indexOf(placed[0])], last = c.track[c.trackMs.indexOf(placed[placed.length - 1])];
  const winds = c.max_wind_kmh ? ` It gives its strongest ${windWords(c.max_wind_kmh)}.` : "";
  return {
    title: "Its track so far",
    text: `${whoOf(c)} placed its centre ${placed.length} times between ${formatDate(new Date(placed[0]))} and ${at(placed[placed.length - 1])}, `
      + `as ${classWords(first.class)} at first and ${classWords(last.class)} at the last. Each step here adds one of those positions; `
      + `the line between them is drawn straight.${winds}`,
    camera: pose(inputs, c.track), clock: { atMs: steps[0], steps }, layers: [], families: ["cyclones"],
    source: [feedOf(c)], confidence: "reported", flightSec: 4, holdSec: clamp(placed.length * STEP_SEC, 8, 16),
  };
}

function forecastChapter(c: Cyclone, inputs: StormInputs): Chapter | null {
  if (c.forecast.length === 0 || c.issuedMs === null || !inWindow(inputs.window, c.issuedMs)) return null;
  const cone = c.cone ? c.cone.flat(2).map(([lon, lat]) => ({ lat, lon })) : [];
  const lastTrack = c.track.at(-1) ?? { lat: c.lat, lon: c.lon };
  const ends = formatDate(new Date(c.forecastMs[c.forecastMs.length - 1]));
  const wash = c.cone
    ? ", and the pale cone where it should stay about two times in three. The cone fades as the forecast ages"
    : "; this forecast came without a cone";
  return {
    title: "Where it may go",
    text: `${ownerOf(c)} forecast, issued ${at(c.issuedMs)}, runs to ${ends}. The dashed line is where its centre is expected${wash}: `
      + "a forecast is not a place.",
    camera: pose(inputs, [lastTrack, ...c.forecast, ...cone]), clock: { atMs: c.issuedMs }, layers: [], families: ["cyclones"],
    source: [feedOf(c)], confidence: "forecast", flightSec: 3, holdSec: 10,
  };
}

function whereChapter(e: EarthEvent, inputs: StormInputs): Chapter {
  const r = e.reports[e.reports.length - 1];
  const winds = r.magnitude?.unit === "kts" ? `, with winds of ${Math.round(r.magnitude.value)} kn` : "";
  const name = e.title.length > MAX_NAME ? `${e.title.slice(0, MAX_NAME - 1)}…` : e.title;
  return {
    title: "Where it is",
    text: `NASA's event tracker last placed ${name} here on ${at(r.at)}${winds}.`,
    camera: pose(inputs, [r]), clock: { atMs: within(inputs.window, r.at) }, layers: [], source: ["eonet"], confidence: "reported", flightSec: 4, holdSec: 8,
  };
}

function cloudsChapter(e: EarthEvent, c: Cyclone | null, inputs: StormInputs, camera: Chapter["camera"], centre: { lat: number; lon: number }): Chapter {
  const onTrack = !!c && c.trackMs.length > 0;
  const lastMs = c ? c.trackMs.at(-1) ?? c.issuedMs ?? inputs.nowMs : e.reports[e.reports.length - 1].at;
  const disc = cloudDisc(centre.lat, centre.lon, inputs.layers);
  const own = c ? feedOf(c) : "eonet";
  // A position stamped ahead of now (a feed's clock) is not "ago"; within the hour, the mark is where it is.
  const agoMs = inputs.nowMs - lastMs;
  const placed = agoMs < HOUR_MS
    ? "Its centre was placed within the hour."
    : `Its centre was last placed ${ageText(agoMs / (24 * HOUR_MS))} ago${onTrack ? ", at the end of its track" : ""}, so the storm may have moved on from its mark.`;
  const base = { title: "Its clouds now", camera, clock: { atMs: within(inputs.window, inputs.nowMs) }, flightSec: 3, holdSec: 10 };
  if (!disc) {
    const wrapped = wrap(centre.lon);
    const lon = `${Math.abs(Math.round(wrapped))}° ${wrapped < 0 ? "W" : "E"}`;
    return {
      ...base, layers: [], source: [own], confidence: "reported",
      text: `Over ${lon}, none of NASA's three cloud discs sees the clouds well: only Meteosat's do, and stories leave those out so `
        + `that playing one asks no new site. The Layers drawer can turn Meteosat's rows on. ${placed}`,
    };
  }
  return {
    ...base, layers: [CLOUD_ROW], source: [CLOUD_ROW, own], confidence: "measured",
    text: `Cloud tops in infrared from ${disc.name}, at its newest frame (frames arrive about an hour late): the coldest, highest `
      + `tops of its thunderstorms are drawn in colour. ${placed}`,
  };
}

function windChapter(camera: Chapter["camera"], lat: number): Chapter {
  const turn = lat < 0 ? "clockwise, as south of the equator" : "anticlockwise, as north of the equator";
  return {
    title: "The wind around it",
    text: `NOAA's GFS forecast of the wind 10 m above the surface, as moving trails: around a tropical cyclone it turns ${turn}. `
      + "A model's wind on a grid about a degree apart, not a measurement, so the tightest winds near the eye are smoothed away.",
    camera, clock: "keep", layers: [], wind: true, source: ["wind"], confidence: "forecast", flightSec: 0, holdSec: 10,
  };
}

function noteOf(c: Cyclone | null, inputs: StormInputs, told: { track: boolean; forecast: boolean }): string | null {
  if (inputs.cyclones === null) return "The cyclone files did not load, so its track and forecast are left out.";
  if (!c) {
    return "No track or forecast for it is in the cyclone files (GDACS once a day, NOAA's National Hurricane Center every six "
      + "hours for the Atlantic and the eastern Pacific), so they are not told.";
  }
  if (!told.track) return "Its file has fewer than two positions the clock reaches, so its track is not told.";
  if (told.forecast) return null;
  return c.forecast.length > 0
    ? "Its forecast was issued outside the time the clock reaches, so where it may go is not told."
    : "Its file has no forecast for it, so where it may go is not told.";
}

export function stormStory(e: EarthEvent, inputs: StormInputs): Story {
  const c = inputs.cyclones ? cycloneFor(e, inputs.cyclones) : null;
  const latest = e.reports[e.reports.length - 1];
  const centre = c ? positionAt(c, inputs.nowMs) : { lat: latest.lat, lon: latest.lon };
  const around = pose(inputs, [{ lat: centre.lat - AROUND_DEG / 2, lon: centre.lon - AROUND_DEG / 2 }, { lat: centre.lat + AROUND_DEG / 2, lon: centre.lon + AROUND_DEG / 2 }]);
  const track = c ? trackChapter(c, inputs) : null;
  const forecast = c ? forecastChapter(c, inputs) : null;
  const opening = c ? [track, forecast].filter((x): x is Chapter => x !== null) : [whereChapter(e, inputs)];
  const chapters = [...(opening.length ? opening : [whereChapter(e, inputs)]), cloudsChapter(e, c, inputs, around, centre), windChapter(around, centre.lat)];
  return { id: `storm-${e.id}`, kind: "storm", title: e.title, chapters, note: noteOf(c, inputs, { track: !!track, forecast: !!forecast }) };
}
