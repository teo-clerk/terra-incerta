// A story and its chapters (fusion phase 6), and the rules every story is checked against before it plays: a story
// is built from today's subjects (stories/*Story.ts), so these rules, not an author, keep it honest. Each chapter says
// what it shows, where that comes from (registry rows, the site's feeds, NASA's event tracker, the Sentinel-2
// archive) and how sure it is; it never switches on a row the visitor must ask for, and its time is one the clock can
// reach and its families have something at.

import type { Pose } from "./camera";

export type Confidence = "reported" | "measured" | "estimated" | "forecast";
export type Family = "fires" | "cyclones" | "launches" | "perimeters";
export type StoryKind = "wildfire" | "storm" | "satellite";

export interface Chapter {
  title: string;
  /** One or two sentences: what is seen, from where, how sure. */
  text: string;
  /** A pose to fly to, or a satellite to ride (its NORAD id): the camera then follows it. */
  camera: Pose | { ride: number };
  /** The clock's time (held, or running at ``speed``), or left as the chapter before set it. */
  clock: { atMs: number; speed?: number } | "keep";
  /** Registry rows drawn over the visitor's switches. */
  layers: readonly string[];
  wind?: boolean;
  families?: readonly Family[];
  /** The event's 10 m pictures; asked for first unless the visitor agreed this visit. */
  picture?: "pair" | "severity";
  source: readonly string[];
  confidence: Confidence;
  /** 0 is a cut. */
  flightSec: number;
  holdSec: number;
}

export interface Story {
  id: string;
  kind: StoryKind;
  title: string;
  chapters: readonly Chapter[];
  /** What the story had to leave out, in a sentence, or null. */
  note: string | null;
}

export interface StoryContext {
  layers: readonly { id: string; ask_first?: boolean; part_of?: string | null }[];
  /** The clock's window; null before the satellites have set it. */
  window: { startMs: number; stopMs: number } | null;
  spans?: Partial<Record<Family, { fromMs: number; toMs: number }>>;
}

/** The site's feeds, by the names their files have. */
export const FEEDS: ReadonlySet<string> = new Set(["catalogue", "launches", "perimeters", "fires", "cyclones-gdacs", "cyclones-nhc", "wind"]);
/** Sources that are neither a row nor a feed: NASA's event tracker, read by the page, and the Sentinel-2 archive. */
const OTHER_SOURCES: ReadonlySet<string> = new Set(["eonet", "sentinel2"]);
const MAX_CHAPTERS = 8;
const MAX_TEXT = 500;
const MAX_TITLE = 80;
const MAX_SEC = 20;
const MAX_ALT_M = 50_000_000;
const MAX_SPEED = 3600;

const isRide = (camera: Chapter["camera"]): camera is { ride: number } => "ride" in camera;
const finiteIn = (v: number, lo: number, hi: number) => Number.isFinite(v) && v >= lo && v <= hi;

function poseProblem(camera: Chapter["camera"]): string | null {
  if (isRide(camera)) return Number.isInteger(camera.ride) && camera.ride > 0 ? null : "it rides no satellite";
  const { lat, lon, alt, heading, pitch, roll } = camera;
  const onEarth = finiteIn(lat, -90, 90) && finiteIn(lon, -180, 180) && finiteIn(alt, 1, MAX_ALT_M);
  return onEarth && [heading, pitch, roll].every(Number.isFinite) ? null : "its camera is off the Earth";
}

function chapterProblems(c: Chapter, ctx: StoryContext): string[] {
  const rows = new Map(ctx.layers.map((l) => [l.id, l]));
  const out: string[] = [];
  if (!c.title || c.title.length > MAX_TITLE) out.push(`its title is empty or over ${MAX_TITLE} characters`);
  if (!c.text) out.push("it has no text");
  else if (c.text.length > MAX_TEXT) out.push(`its text is over ${MAX_TEXT} characters`);
  if (!finiteIn(c.flightSec, 0, MAX_SEC) || !finiteIn(c.holdSec, 0, MAX_SEC)) out.push(`its flight or hold is outside 0 to ${MAX_SEC} s`);
  const pose = poseProblem(c.camera);
  if (pose) out.push(pose);
  for (const id of c.layers) {
    const row = rows.get(id);
    if (!row) out.push(`no layer ${id}`);
    else if (row.ask_first) out.push(`${id} is asked for only by the visitor's press`);
    else if (row.part_of) out.push(`${id} is a part, drawn under its whole's switch`);
  }
  if (c.source.length === 0) out.push("no source given");
  for (const s of c.source) if (!rows.has(s) && !FEEDS.has(s) && !OTHER_SOURCES.has(s)) out.push(`no source ${s}`);
  if (c.clock !== "keep") {
    const { atMs, speed } = c.clock;
    const w = ctx.window;
    if (!Number.isFinite(atMs) || (w && (atMs < w.startMs || atMs > w.stopMs))) out.push("its time is outside the clock's window");
    if (speed !== undefined && !finiteIn(speed, 0, MAX_SPEED)) out.push(`its clock speed is outside 0 to ${MAX_SPEED}`);
    for (const f of c.families ?? []) {
      const span = ctx.spans?.[f];
      if (span && (atMs < span.fromMs || atMs > span.toMs)) out.push(`${f} has nothing at its time`);
    }
  }
  return out;
}

/** Everything wrong with ``story``, in words; empty when it may play. */
export function storyProblems(story: Story, ctx: StoryContext): string[] {
  if (story.chapters.length < 1 || story.chapters.length > MAX_CHAPTERS) return [`a story has 1 to ${MAX_CHAPTERS} chapters`];
  return story.chapters.flatMap((c, i) => chapterProblems(c, ctx).map((p) => `chapter ${i + 1}: ${p}`));
}
