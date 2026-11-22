import { describe, expect, it } from "vitest";
import type { Pose } from "./camera";
import { MAX_TICK_SEC, START, step, type PlaybackAction, type PlaybackState } from "./playback";
import type { Timed } from "./timeline";

const pose = (lon: number): Pose => ({ lat: 0, lon, alt: 1e6, heading: 0, pitch: -90, roll: 0 });
const CHAPTERS: Timed[] = [
  { flightSec: 2, holdSec: 4, camera: pose(0) },
  { flightSec: 2, holdSec: 4, camera: pose(10) },
  { flightSec: 0, holdSec: 6, camera: pose(20) },
];
const run = (actions: PlaybackAction[], from: PlaybackState = START) => actions.reduce((s, a) => step(s, a, CHAPTERS), from);
/** ``sec`` of playing time, as the player's frames would give it (an eighth of a second each). */
const frames = (sec: number): PlaybackAction[] => Array.from({ length: Math.round(sec * 8) }, () => ({ type: "tick", dtSec: 0.125 }));

describe("playing a story", () => {
  it("starts paused at the first chapter, and moves only while playing", () => {
    expect(START).toEqual({ index: 0, playing: false, elapsedSec: 0, ended: false, visit: 0 });
    expect(run(frames(3))).toEqual(START);
    expect(run([{ type: "play" }, ...frames(3)])).toMatchObject({ index: 0, playing: true, elapsedSec: 3, visit: 0 });
  });

  it("moves to the next chapter when one ends, counting the visit, and pauses on the last at the end", () => {
    expect(run([{ type: "play" }, ...frames(6)])).toMatchObject({ index: 1, elapsedSec: 6, visit: 1 });
    const end = run([{ type: "play" }, ...frames(30)]);
    expect(end).toEqual({ index: 2, playing: false, elapsedSec: 18, ended: true, visit: 2 });
    // Playing again from the end starts over, as a new visit to the first chapter.
    expect(run([{ type: "play" }], end)).toEqual({ index: 0, playing: true, elapsedSec: 0, ended: false, visit: 3 });
  });

  it("moves at most a quarter of a second a tick, so a long gap between frames skips no chapter", () => {
    expect(run([{ type: "play" }, { type: "tick", dtSec: 100 }])).toMatchObject({ index: 0, elapsedSec: MAX_TICK_SEC });
  });

  it("goes to a chapter's start, next and previous; previous early in a chapter goes back one", () => {
    expect(run([{ type: "chapter", index: 2 }])).toMatchObject({ index: 2, elapsedSec: 12, visit: 1 });
    expect(run([{ type: "next" }])).toMatchObject({ index: 1, elapsedSec: 6 });
    expect(run([{ type: "next" }, { type: "next" }, { type: "next" }])).toMatchObject({ index: 2, elapsedSec: 18, ended: true, playing: false });
    // Back to the start of the chapter playing is a new visit too: its flight starts again.
    expect(run([{ type: "chapter", index: 1 }, { type: "play" }, ...frames(3), { type: "previous" }])).toMatchObject({ index: 1, elapsedSec: 6, visit: 2 });
    expect(run([{ type: "chapter", index: 1 }, { type: "previous" }])).toMatchObject({ index: 0, elapsedSec: 0 });
    expect(run([{ type: "previous" }])).toMatchObject({ index: 0, elapsedSec: 0 });
  });

  it("toggles, ignores a bad chapter or time, and keeps playing across a chapter step", () => {
    expect(run([{ type: "toggle" }])).toMatchObject({ playing: true });
    expect(run([{ type: "toggle" }, { type: "toggle" }])).toMatchObject({ playing: false });
    expect(run([{ type: "chapter", index: 7 }])).toEqual(START);
    expect(run([{ type: "play" }, { type: "tick", dtSec: Number.NaN }])).toMatchObject({ elapsedSec: 0 });
    expect(run([{ type: "play" }, { type: "tick", dtSec: -5 }])).toMatchObject({ elapsedSec: 0 });
    expect(run([{ type: "play" }, { type: "next" }])).toMatchObject({ index: 1, playing: true });
  });

  it("agrees with the seek on which chapter an exact boundary is", () => {
    const thirds: Timed[] = [0.1, 0.2, 0.3].map((h) => ({ flightSec: 0.1, holdSec: h, camera: pose(0) }));
    const s = thirds.slice(1).reduce((state, _, i) => step(state, { type: "chapter", index: i + 1 }, thirds), START);
    expect(s.index).toBe(2);
    expect(step({ ...s, playing: true }, { type: "tick", dtSec: 1e-12 }, thirds).index).toBe(2);
  });
});
