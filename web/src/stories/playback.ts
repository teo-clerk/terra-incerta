// Where a story's playback is: which chapter, whether it plays, how far into the story (fusion phase 6). A reducer
// over the chapters' times (timeline.ts), so the player's loop, its buttons and its keys all go through one rule,
// and the tests drive it with time given rather than waited for. It starts paused: a story plays on a press.

import { chapterAt, chapterTiming, type Timed } from "./timeline";

export interface PlaybackState {
  index: number;
  playing: boolean;
  elapsedSec: number;
  ended: boolean;
  /** Counts each entry into a chapter (played into, or jumped to, the same one included), so the player sets the
   * chapter's clock and layers, and starts its flight, once per entry rather than on every tick. */
  visit: number;
}

export type PlaybackAction =
  | { type: "play" }
  | { type: "pause" }
  | { type: "toggle" }
  | { type: "tick"; dtSec: number }
  | { type: "chapter"; index: number }
  | { type: "next" }
  | { type: "previous" };

export const START: PlaybackState = { index: 0, playing: false, elapsedSec: 0, ended: false, visit: 0 };
/** "Previous" this early in a chapter goes back a chapter; later, to the chapter's start. */
const BACK_A_CHAPTER_SEC = 1.5;
/** The most one tick moves the story: a tab in the background, or a long frame, does not skip chapters. */
export const MAX_TICK_SEC = 0.25;

function at(state: PlaybackState, chapters: readonly Timed[], elapsedSec: number, playing: boolean): PlaybackState {
  const total = chapterTiming(chapters, 0).totalSec;
  const ended = elapsedSec >= total;
  const index = ended ? chapters.length - 1 : chapterAt(chapters, elapsedSec);
  const visit = index !== state.index ? state.visit + 1 : state.visit;
  return ended ? { index, playing: false, elapsedSec: total, ended: true, visit } : { index, playing, elapsedSec, ended: false, visit };
}

const startOf = (chapters: readonly Timed[], index: number) => chapterTiming(chapters, index).startSec;

export function step(state: PlaybackState, action: PlaybackAction, chapters: readonly Timed[]): PlaybackState {
  if (chapters.length === 0) return state;
  switch (action.type) {
    case "play":
      return state.ended ? { ...START, playing: true, visit: state.visit + 1 } : { ...state, playing: true };
    case "pause":
      return { ...state, playing: false };
    case "toggle":
      return step(state, { type: state.playing ? "pause" : "play" }, chapters);
    case "tick":
      if (!state.playing || !Number.isFinite(action.dtSec) || action.dtSec <= 0) return state;
      return at(state, chapters, state.elapsedSec + Math.min(action.dtSec, MAX_TICK_SEC), true);
    case "chapter":
      if (!Number.isInteger(action.index) || action.index < 0 || action.index >= chapters.length) return state;
      return { index: action.index, playing: state.playing, elapsedSec: startOf(chapters, action.index), ended: false, visit: state.visit + 1 };
    case "next":
      return state.index + 1 < chapters.length
        ? step(state, { type: "chapter", index: state.index + 1 }, chapters)
        : at(state, chapters, Number.POSITIVE_INFINITY, false);
    case "previous": {
      const intoChapter = state.elapsedSec - startOf(chapters, state.index);
      const index = intoChapter < BACK_A_CHAPTER_SEC ? Math.max(0, state.index - 1) : state.index;
      return step({ ...state, ended: false }, { type: "chapter", index }, chapters);
    }
  }
}
