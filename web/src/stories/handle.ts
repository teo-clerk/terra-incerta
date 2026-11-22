// The types the landing page shares with the story player's chunk (fusion phase 6): what a story is about, and the
// handle the end-to-end tests read and drive it by. Types only, so importing them adds nothing to the landing page.

import type { EarthEvent } from "../events/types";
import type { Pose } from "./camera";
import type { PlaybackAction } from "./playback";

/** What a story is told of; its chapters are built from today's data when it starts (stories/*Story.ts). */
export type StorySubject = { kind: "wildfire" | "storm"; event: EarthEvent };

export interface StoryReport {
  /** "preparing" while its data loads; "refused" when the rules found problems; then "ready". */
  phase: "preparing" | "refused" | "ready";
  id: string | null;
  chapters: string[];
  problems: string[];
  note: string | null;
  index: number;
  playing: boolean;
  ended: boolean;
  elapsedSec: number;
  totalSec: number;
  /** The pose the chapter flies to. */
  pose: Pose | null;
  /** What the chapter waits for before its time moves (gate.ts). */
  gate: "consent" | "searching" | "measuring" | null;
}

export interface StoryHandle {
  report: () => StoryReport;
  act: (action: PlaybackAction) => void;
}
