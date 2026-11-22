// The satellite story (fusion phase 6, stage 4): a satellite ridden round one whole orbit from the clock's time when
// "Ride one orbit" was pressed, the strip it images painted beneath it, then the minutes around its next pass over the
// place its card names, in that card's own words (fieldguide/departures.ts), so the card and the story agree.
// The orbit is swept through in one chapter, about 300 times faster than real time, since a chapter lasts at most
// 20 seconds (format.ts). With reduced motion the camera stays still above it rather than riding.

import { orbitFacts } from "../fieldguide/facts";
import { formatDate, formatTime } from "../lib/format";
import { elementAgeDays, gate, swathInterval, type Tracked } from "../satellites/orbit";
import type { Pose } from "./camera";
import type { Chapter, Story } from "./format";
import type { SatelliteSubject } from "./handle";

export type GeoBox = { west: number; south: number; east: number; north: number };

export interface SatelliteInputs {
  window: { startMs: number; stopMs: number } | null;
  /** Where the camera looks straight down on a box beside the story's panel (cameraPose.ts). */
  frame: (box: GeoBox) => { lat: number; lon: number; alt: number };
  /** The whole Earth's disc beside the panel, centred on a point (cameraPose.ts, discBeside). */
  disc: (lat: number, lon: number) => Pose;
  reduceMotion: boolean;
}

const MIN_MS = 60_000;
const RIDE_SEC = 20;
/** The pass is shown from this long before the satellite reaches the place to as long after. */
const PASS_HALF_MS = 4 * MIN_MS;
const PASS_SEC = 12;
/** How far around the place the pass chapter looks, in degrees of latitude: wide enough to see the strip cross it. */
const PASS_BOX_DEG = 7;


const at = (ms: number) => `${formatTime(new Date(ms))} UTC on ${formatDate(new Date(ms))}`;
const down = (lat: number, lon: number, alt: number): Pose => ({ lat, lon, alt, heading: 0, pitch: -90, roll: 0 });

/** Straight down on a box of ``deg`` latitude around a point, its longitudes widened for the latitude (and kept under
 * a half turn), framed beside the panel. */
function overBox(lat: number, lon: number, deg: number, inputs: SatelliteInputs): Pose {
  const half = deg / 2;
  const south = Math.max(-89, lat - half), north = Math.min(89, lat + half);
  const wide = Math.min(90, half / Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  return { ...down(0, 0, 0), ...inputs.frame({ west: lon - wide, south, east: lon + wide, north }) };
}

/** What the paint beneath it shows, as the paint draws it (satellites/paint.ts). */
function paintWords(t: Tracked, altitudeKm: number): string {
  const s = t.record.swath;
  const interval = swathInterval(t.record, altitudeKm);
  const strip = interval ? `the ${Math.round(interval[1] - interval[0])} km strip` : "the strip";
  if (s.sees === "radar") return `The strip its radar images is painted beneath it, day and night.`;
  if (s.daylight_only) return `${strip[0].toUpperCase()}${strip.slice(1)} its camera images is painted beneath it where the sun is up; on the night side it images nothing.`;
  return `${strip[0].toUpperCase()}${strip.slice(1)} it measures is painted beneath it.`;
}

/** A place's name in a title or a sentence, cut so the chapter keeps to the story's limits (format.ts). */
const MAX_PLACE = 40;
const placeWords = (name: string) => (name.length > MAX_PLACE ? `${name.slice(0, MAX_PLACE - 1)}…` : name);

/** Where the ride starts: the clock's time, or earlier if a whole orbit from it would pass the clock's window. */
function rideStart(subject: SatelliteSubject, periodMs: number, w: SatelliteInputs["window"]): number {
  if (!w) return subject.startMs;
  return Math.max(w.startMs, Math.min(subject.startMs, w.stopMs - periodMs));
}

function rideChapter(subject: SatelliteSubject, inputs: SatelliteInputs): { chapter: Chapter; startMs: number; untilMs: number; images: boolean } {
  const t = subject.satellite;
  const name = t.record.name;
  const first = orbitFacts(t, new Date(subject.startMs));
  const periodMin = first?.periodMin ?? 100;
  const startMs = rideStart(subject, periodMin * MIN_MS, inputs.window);
  const facts = startMs === subject.startMs ? first : orbitFacts(t, new Date(startMs));
  const untilMs = startMs + periodMin * MIN_MS;
  const rate = Math.round((periodMin * 60) / RIDE_SEC);
  const altitude = Math.round(facts?.altitudeKm ?? 0);
  const still = inputs.reduceMotion || !facts;
  const how = still
    ? `The camera stays still above where ${name} starts while it goes round one whole orbit, behind the Earth and back, ${altitude} km up:`
    : `The camera rides ${name} round one whole orbit, ${altitude} km up:`;
  const images = gate(t, new Date(startMs)).draw;
  const painted = images ? paintWords(t, facts?.altitudeKm ?? 0) : "It is not imaging now, so nothing is painted beneath it.";
  const age = Math.abs(elementAgeDays(t, new Date(startMs))).toFixed(1);
  const text = `${how} ${Math.round(periodMin)} minutes in ${RIDE_SEC} seconds, the clock ${rate} times faster than real time. `
    + `${painted} Its place is forecast from orbit data ${age} days old.`;
  // Still, the whole disc beside the panel, over where it starts: it goes behind the Earth and comes back.
  const camera = still ? inputs.disc(facts?.lat ?? subject.place.lat, facts?.lon ?? subject.place.lon) : { ride: t.record.norad };
  return {
    startMs, untilMs, images,
    chapter: {
      title: "One orbit", text, camera, clock: { atMs: startMs, untilMs }, layers: [], source: ["elements"],
      confidence: "forecast", flightSec: "ride" in camera ? 0 : 3, holdSec: RIDE_SEC,
    },
  };
}

/** The pass in the card's own words (fieldguide/departures.ts): the next one, the one under way, or why there is none. */
function passChapter(subject: SatelliteSubject, inputs: SatelliteInputs): { chapter: Chapter; reached: boolean } {
  const { row } = subject;
  const place = placeWords(subject.place.name);
  const name = subject.satellite.record.name;
  const camera = overBox(subject.place.lat, subject.place.lon, PASS_BOX_DEG, inputs);
  const base = { camera, layers: [], source: ["elements"], confidence: "forecast" as const, flightSec: 3 };
  if (!row || !row.at) {
    const why = row ? row.why : `Its passes over ${place} are not known.`;
    return { reached: true, chapter: { ...base, title: `Passes over ${place}`, text: why, clock: "keep", holdSec: 8 } };
  }
  const passMs = row.at.getTime();
  const w = inputs.window;
  const reached = !w || (passMs - PASS_HALF_MS >= w.startMs && passMs + PASS_HALF_MS <= w.stopMs);
  const now = row.status === "IMAGING NOW";
  const said = now ? `${name} is imaging ${place} now, since ${at(passMs)}. ${row.why}` : `${name} next images ${place} at ${at(passMs)}. ${row.why}`;
  const title = now ? `Over ${place} now` : `Next over ${place}`;
  if (!reached) return { reached, chapter: { ...base, title, text: said, clock: "keep", holdSec: 8 } };
  return {
    reached,
    chapter: {
      ...base, title, text: `${said} The clock sweeps the ${(2 * PASS_HALF_MS) / MIN_MS} minutes around it, so its strip is seen crossing the place.`,
      clock: { atMs: passMs - PASS_HALF_MS, untilMs: passMs + PASS_HALF_MS }, holdSec: PASS_SEC,
    },
  };
}

export function satelliteStory(subject: SatelliteSubject, inputs: SatelliteInputs): Story {
  const t = subject.satellite;
  const ride = rideChapter(subject, inputs);
  const pass = passChapter(subject, inputs);
  const earlier = Math.round((subject.startMs - ride.startMs) / MIN_MS);
  const notes = [
    earlier > 0 ? `The clock's window ends within an orbit of the clock's time, so the ride starts ${earlier} minutes earlier.` : null,
    ride.images && !gate(t, new Date(ride.untilMs)).draw ? "Its orbit data runs out during this orbit, so it is not drawn to the end." : null,
    pass.reached ? null : "The clock cannot reach its next pass, so the pass is told but not shown.",
  ].filter((n): n is string => n !== null);
  return { id: `satellite:${t.record.norad}`, kind: "satellite", title: t.record.name, chapters: [ride.chapter, pass.chapter], note: notes.length ? notes.join(" ") : null };
}
