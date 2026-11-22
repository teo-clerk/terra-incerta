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
  /** The clock's time (held, or running at ``speed``), or left as the chapter before set it. ``steps``: held times
   * landed on in turn over the hold (the first is ``atMs``), so a track can be told point by point as fast as the
   * story moves, not the clock's speeds; ``untilMs``: the clock swept from ``atMs`` to it over the hold (an orbit
   * in twenty seconds). Both follow the story's own time, so its pause, steps and reduced motion hold them too. */
  clock: { atMs: number; speed?: number; steps?: readonly number[]; untilMs?: number } | "keep";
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
const OTHER_SOURCES: ReadonlySet<string> = new Set(["eonet", "sentinel2", "elements"]);
const MAX_CHAPTERS = 8;
const MAX_TEXT = 500;
const MAX_TITLE = 80;
const MAX_SEC = 20;
const MAX_ALT_M = 50_000_000;
const MAX_SPEED = 3600;
const MAX_STEPS = 80;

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
    if (c.clock.steps) out.push(...stepProblems(c.clock, c.families ?? [], ctx));
    if (c.clock.untilMs !== undefined) out.push(...sweepProblems(c.clock, c.holdSec, ctx));
  }
  return out;
}

function sweepProblems(clock: { atMs: number; speed?: number; steps?: readonly number[]; untilMs?: number }, holdSec: number, ctx: StoryContext): string[] {
  const until = Number(clock.untilMs);
  const out: string[] = [];
  if (clock.speed !== undefined && clock.speed > 0) out.push("its clock both runs and sweeps");
  if (clock.steps) out.push("its clock both steps and sweeps");
  if (!Number.isFinite(until) || until <= clock.atMs) return [...out, "its clock's sweep does not move forward"];
  const w = ctx.window;
  if (w && until > w.stopMs) out.push("its sweep ends outside the clock's window");
  if (!(holdSec > 0) || (until - clock.atMs) / 1000 / holdSec > MAX_SPEED) out.push(`its sweep is faster than ${MAX_SPEED} times`);
  return out;
}

/** Where a sweeping clock is, ``holdProgress`` (0 to 1) through its chapter's hold: at its time through the flight,
 * at its end as the hold ends. */
export function sweepAt(clock: { atMs: number; untilMs: number }, holdProgress: number): number {
  const p = Math.max(0, Math.min(1, Number(holdProgress) || 0));
  return clock.atMs + (clock.untilMs - clock.atMs) * p;
}

function stepProblems(clock: { atMs: number; speed?: number; steps?: readonly number[] }, families: readonly Family[], ctx: StoryContext): string[] {
  const steps = clock.steps ?? [];
  const out: string[] = [];
  if (steps.length > MAX_STEPS) return [`it has more than ${MAX_STEPS} steps`];
  if (clock.speed !== undefined && clock.speed > 0) out.push("its clock both runs and steps");
  if (steps[0] !== clock.atMs) out.push("its steps do not start at its time");
  if (steps.some((t, i) => !Number.isFinite(t) || (i > 0 && t <= steps[i - 1]))) out.push("its steps are not in order");
  const w = ctx.window;
  if (w && steps.some((t) => t < w.startMs || t > w.stopMs)) out.push("a step is outside the clock's window");
  for (const f of families) {
    const span = ctx.spans?.[f];
    if (span && steps.some((t) => t < span.fromMs || t > span.toMs)) out.push(`${f} has nothing at a step`);
  }
  return out;
}

/** The step a stepped clock is on, ``holdProgress`` (0 to 1) through its chapter's hold: each step an equal share of
 * the hold, the last one reached as the hold ends (and held through its flight, the first). */
export function stepAt(steps: readonly number[], holdProgress: number): number {
  const i = Math.floor(Math.max(0, Math.min(1, Number(holdProgress) || 0)) * steps.length);
  return steps[Math.min(steps.length - 1, i)];
}

/** Everything wrong with ``story``, in words; empty when it may play. */
export function storyProblems(story: Story, ctx: StoryContext): string[] {
  if (story.chapters.length < 1 || story.chapters.length > MAX_CHAPTERS) return [`a story has 1 to ${MAX_CHAPTERS} chapters`];
  return story.chapters.flatMap((c, i) => chapterProblems(c, ctx).map((p) => `chapter ${i + 1}: ${p}`));
}
