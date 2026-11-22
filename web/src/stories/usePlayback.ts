// A story played on the globe (fusion phase 6): the frame loop that moves its time, each chapter set once as it is
// entered, the camera flown along the chapter's flight, and the visitor's hands. A drag or a wheel on the globe pauses
// it; Space plays and pauses while the globe (or nothing) has the focus; the arrows step a chapter there and in the
// panel. Escape is the page's (it ends the story first, GlobeView.tsx).
//
// The camera is set only during a flight. A chapter's flight starts from wherever the camera is when it starts (so a
// view the visitor moved during a pause is flown on from, not jumped back from), and a flight paused half way goes on
// from the camera's place when play resumes. A chapter entered while paused, or any with reduced motion, is a cut.
// A stepped or sweeping clock (format.ts) is set beside the camera, from the story's own time, so it pauses and steps
// with it. A ride chapter hands the camera to Cesium's tracked entity (the ride-along) and the story lets go of it on
// every way out: the next chapter, Previous, the end.

import { JulianDate } from "@cesium/core";
import type { CesiumWidget } from "@cesium/engine";
import { useEffect, useMemo, useReducer, useRef, useState, type Dispatch, type RefObject } from "react";
import { governorOf } from "../globe/renderGovernor";
import { poseAt, type Pose } from "./camera";
import { poseOf, setPose } from "./cameraPose";
import { stepAt, sweepAt, type Chapter, type Story } from "./format";
import type { PictureGate } from "./gate";
import { START, step, type PlaybackAction, type PlaybackState } from "./playback";
import { chapterTiming, seek, type Timed } from "./timeline";

type Args = {
  viewer: CesiumWidget;
  story: Story;
  reduceMotion: boolean;
  apply: (chapter: Chapter) => void;
  setStatus: (text: string) => void;
  /** Whether a key pressed on this target belongs to the globe (the globe itself, or the page's body). */
  keyScope: (target: EventTarget | null) => boolean;
  panel: RefObject<HTMLElement | null>;
  /** What a chapter waits for before its time moves (gate.ts); its time stands still while this is not null. */
  gateOf: (chapter: Chapter) => PictureGate;
  /** Sets the globe's clock to a stepped chapter's step. */
  stepClock: (ms: number) => void;
};

export type Playback = { state: PlaybackState; dispatch: Dispatch<PlaybackAction>; timed: readonly Timed[]; totalSec: number; gate: PictureGate };

type Flight = { from: Pose; p0: number; done: boolean };

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const isPose = (c: Chapter["camera"]): c is Pose => !("ride" in c);

export function usePlayback({ viewer, story, reduceMotion, apply, setStatus, keyScope, panel, gateOf, stepClock }: Args): Playback {
  // The pose the camera had when the story started: the first chapter flies from it.
  const [start] = useState(() => poseOf(viewer));
  const timed = useMemo<Timed[]>(() => story.chapters.map((c) => ({
    flightSec: reduceMotion ? 0 : c.flightSec, holdSec: c.holdSec, camera: isPose(c.camera) ? c.camera : start,
  })), [story, reduceMotion, start]);
  const totalSec = chapterTiming(timed, 0).totalSec;
  // It plays at once: the press that started the story was the visitor's.
  const [state, dispatch] = useReducer((s: PlaybackState, a: PlaybackAction) => step(s, a, timed), { ...START, playing: true });
  const flight = useRef<Flight | null>(null);
  // The clock time the story last set, held against the visitor's own clock controls (below).
  const heldAt = useRef<number | null>(null);
  const gate = gateOf(story.chapters[state.index]);

  const place = (elapsedSec: number) => {
    const f = flight.current;
    const s = seek(timed, totalSec > 0 ? elapsedSec / totalSec : 0, start);
    const clock = s ? story.chapters[s.index].clock : "keep";
    const at = !s || clock === "keep" ? null
      : clock.steps ? stepAt(clock.steps, s.holdProgress)
        : clock.untilMs !== undefined ? sweepAt({ atMs: clock.atMs, untilMs: clock.untilMs }, s.holdProgress) : null;
    if (at !== null && heldAt.current !== at) { heldAt.current = at; stepClock(at); }
    if (!f || f.done || !s || !isPose(story.chapters[s.index].camera)) return;
    const p = f.p0 >= 1 ? 1 : clamp01((s.cameraProgress - f.p0) / (1 - f.p0));
    setPose(viewer, poseAt(f.from, timed[s.index].camera, p));
    if (p >= 1) f.done = true;
  };

  // Pausing, playing again and the end are said in the live region too, not only shown. Before the chapter's entry
  // below, so a chapter entered in the same moment is what is said.
  // The end is said however it is reached: by the story's own time, or by Next on its last chapter while paused.
  const said = useRef({ playing: state.playing, ended: state.ended });
  useEffect(() => {
    if (said.current.playing === state.playing && said.current.ended === state.ended) return;
    said.current = { playing: state.playing, ended: state.ended };
    setStatus(state.ended ? "The end of the story. The play button plays it again." : state.playing ? "Playing." : "Paused.");
  }, [state.playing, state.ended, setStatus]);

  // Each entry into a chapter: its layers, wind, families and clock, its words for the live region, and its flight.
  const entered = useRef(-1);
  useEffect(() => {
    if (entered.current === state.visit) return;
    entered.current = state.visit;
    const c = story.chapters[state.index];
    apply(c);
    setStatus(`Chapter ${state.index + 1} of ${story.chapters.length}: ${c.title}. ${c.text}`);
    flight.current = { from: poseOf(viewer), p0: state.playing ? 0 : 1, done: false };
    heldAt.current = null;
    place(state.elapsedSec);
    // ``place`` reads this render's flight and times; the chapter is entered once per visit, not per render.
  }, [state.visit, state.index, state.playing, state.elapsedSec, story, apply, setStatus, viewer]);

  // A stepped or sweeping chapter holds its time against the visitor's own clock controls, playing or paused: the
  // clock's tick puts it back (a running clock keeps the globe drawing, so the tick comes while it runs).
  const chapterClock = story.chapters[state.index].clock;
  const held = chapterClock !== "keep" && (chapterClock.steps !== undefined || chapterClock.untilMs !== undefined);
  useEffect(() => {
    if (!held) return;
    const hold = () => {
      const at = heldAt.current;
      if (at !== null && Math.abs(JulianDate.toDate(viewer.clock.currentTime).getTime() - at) > 1) stepClock(at);
    };
    return viewer.clock.onTick.addEventListener(hold);
  }, [viewer, held, stepClock]);
  // A ride chapter hands the camera to the satellite's tracked entity for its visit. Leaving it (the next chapter,
  // Previous, the end) lets go, before the next chapter's entry reads where the camera is (React runs every effect's
  // cleanup before any effect's setup); Cesium puts the camera back in the Earth's frame as it lets go. Only the
  // story's own ride is let go: something else tracked since is left alone.
  const chapterCamera = story.chapters[state.index].camera;
  const rideNorad = "ride" in chapterCamera ? chapterCamera.ride : null;
  useEffect(() => {
    if (rideNorad === null) return;
    const entity = viewer.entities.getById(`sat-${rideNorad}`);
    if (!entity) return;
    viewer.camera.cancelFlight();
    viewer.trackedEntity = entity;
    return () => { if (!viewer.isDestroyed() && viewer.trackedEntity === entity) viewer.trackedEntity = undefined; };
  }, [viewer, rideNorad, state.visit]);

  // The globe keeps drawing while the story's time moves.
  useEffect(() => { governorOf(viewer)?.hold("story", state.playing && !gate); }, [viewer, state.playing, gate]);
  useEffect(() => () => governorOf(viewer)?.hold("story", false), [viewer]);

  // Play resumed: a flight left half way goes on from the camera's place.
  const wasPlaying = useRef(state.playing);
  useEffect(() => {
    const f = flight.current;
    if (state.playing && !wasPlaying.current && f && !f.done) {
      const s = seek(timed, totalSec > 0 ? state.elapsedSec / totalSec : 0, start);
      flight.current = { from: poseOf(viewer), p0: s?.cameraProgress ?? 0, done: false };
    }
    wasPlaying.current = state.playing;
  }, [state.playing, state.elapsedSec, viewer, timed, totalSec, start]);

  // The flight follows the story's time, and only while it plays: a render for any other reason (the visitor
  // dragging the globe during a pause redraws the page) leaves the camera where the visitor put it.
  useEffect(() => { if (state.playing) place(state.elapsedSec); }, [state.playing, state.elapsedSec]);

  // Time moves while the story plays and its chapter waits for nothing (a 10 m chapter waits for the visitor's yes,
  // then its pictures); the visitor's own play or pause is left as it was either way.
  useEffect(() => {
    if (!state.playing || gate) return;
    let last = performance.now();
    let id = requestAnimationFrame(function frame(now) {
      dispatch({ type: "tick", dtSec: (now - last) / 1000 });
      last = now;
      id = requestAnimationFrame(frame);
    });
    return () => cancelAnimationFrame(id);
  }, [state.playing, gate]);

  useEffect(() => {
    const canvas = viewer.canvas;
    const pause = () => dispatch({ type: "pause" });
    canvas.addEventListener("pointerdown", pause);
    canvas.addEventListener("wheel", pause, { passive: true });
    return () => { canvas.removeEventListener("pointerdown", pause); canvas.removeEventListener("wheel", pause); };
  }, [viewer]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const inPanel = panel.current?.contains(e.target as Node | null) ?? false;
      if (!inPanel && !keyScope(e.target)) return;
      // In the panel a focused button answers Space itself.
      const action: PlaybackAction | null = e.key === " " && !inPanel ? { type: "toggle" }
        : e.key === "ArrowRight" ? { type: "next" } : e.key === "ArrowLeft" ? { type: "previous" } : null;
      if (!action) return;
      e.preventDefault();
      dispatch(action);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keyScope, panel]);

  return { state, dispatch, timed, totalSec, gate };
}
