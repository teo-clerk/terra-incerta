// Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/director/timeline.js (sceneTimingForShot and
// sceneSeekState). A story's elapsed time as a chapter, its phase (the flight to its pose, then the hold) and the
// camera's pose. Changed from GEV: a chapter's times are its own fields rather than resolver callbacks; a 0-second
// flight is a cut (GEV made it 4 s); a story of no length seeks to its start (GEV divided by 0).

import { poseAt, type Pose } from "./camera";

export interface Timed {
  flightSec: number;
  holdSec: number;
  camera: Pose;
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const lengthOf = (c: Timed) => Math.max(0, c.flightSec) + Math.max(0, c.holdSec);

export interface ChapterTiming {
  totalSec: number;
  startSec: number;
  endSec: number;
  startProgress: number;
  endProgress: number;
}

/** Where chapter ``index`` starts and ends, in seconds and as a share of the story. */
export function chapterTiming(chapters: readonly Timed[], index: number): ChapterTiming {
  const lengths = chapters.map(lengthOf);
  const totalSec = lengths.reduce((sum, d) => sum + d, 0);
  const startSec = lengths.slice(0, Math.max(0, index)).reduce((sum, d) => sum + d, 0);
  const endSec = Math.min(totalSec, startSec + (lengths[index] ?? 0));
  return {
    totalSec, startSec, endSec,
    startProgress: totalSec > 0 ? startSec / totalSec : 0,
    endProgress: totalSec > 0 ? endSec / totalSec : 1,
  };
}

export interface SeekState {
  index: number;
  progress: number;
  elapsedSec: number;
  totalSec: number;
  chapterElapsedSec: number;
  /** 0 to 1 through the flight; 1 for a cut. */
  cameraProgress: number;
  holdElapsedSec: number;
  holdProgress: number;
  camera: Pose;
}

/** The chapter at ``normalized`` (0 to 1) of the story, and where it starts: the one rule for "which chapter", used by
 * the seek and by the playback. An exact boundary is the next chapter. */
function locate(lengths: readonly number[], totalSec: number, normalized: number): { index: number; startSec: number } {
  let startSec = 0;
  for (let i = 0; i < lengths.length; i += 1) {
    const endSec = startSec + lengths[i];
    // Compared as shares: a chapter's start share times the total can round below its start and pick the one before.
    if (i === lengths.length - 1 || normalized < endSec / totalSec) return { index: i, startSec };
    startSec = endSec;
  }
  return { index: 0, startSec: 0 };
}

/** The chapter playing ``elapsedSec`` into the story. */
export function chapterAt(chapters: readonly Timed[], elapsedSec: number): number {
  if (chapters.length === 0) return 0;
  const lengths = chapters.map(lengthOf);
  const totalSec = lengths.reduce((sum, d) => sum + d, 0);
  return totalSec > 0 ? locate(lengths, totalSec, clamp01(elapsedSec / totalSec)).index : 0;
}

/** The story at ``progress`` (0 to 1) of its length; the first chapter flies from ``start``, the camera's pose. */
export function seek(chapters: readonly Timed[], progress: number, start: Pose): SeekState | null {
  if (chapters.length === 0) return null;
  const lengths = chapters.map(lengthOf);
  const totalSec = lengths.reduce((sum, d) => sum + d, 0);
  const normalized = totalSec > 0 ? clamp01(Number(progress) || 0) : 0;
  const targetSec = normalized * totalSec;
  const { index, startSec } = totalSec > 0 ? locate(lengths, totalSec, normalized) : { index: 0, startSec: 0 };
  // The elapsed time stays inside the chosen chapter, so it agrees with ``index`` when the target rounded below.
  const elapsedSec = Math.max(targetSec, startSec);
  const chapter = chapters[index];
  const flightSec = Math.max(0, chapter.flightSec);
  const holdSec = Math.max(0, chapter.holdSec);
  const chapterElapsedSec = Math.max(0, Math.min(flightSec + holdSec, elapsedSec - startSec));
  const cameraProgress = flightSec > 0 ? clamp01(chapterElapsedSec / flightSec) : 1;
  const holdElapsedSec = Math.max(0, chapterElapsedSec - flightSec);
  const from = index === 0 ? start : chapters[index - 1].camera;
  return {
    index,
    progress: totalSec > 0 ? elapsedSec / totalSec : 0,
    elapsedSec,
    totalSec,
    chapterElapsedSec,
    cameraProgress,
    holdElapsedSec,
    holdProgress: holdSec > 0 ? clamp01(holdElapsedSec / holdSec) : 1,
    camera: poseAt(from, chapter.camera, cameraProgress),
  };
}
