// A story being told on the globe (fusion phase 6), on the landing page's side: what it is about, what its chapter
// shows over the visitor's own choices, and the give-back. The player (stories/StoryPlayer.tsx, a chunk of its own)
// plays the chapters and calls ``apply`` as each one starts and ``end`` when the visitor stops.
//
// A story never writes over what the visitor chose. Its layers are drawn over their switches (layers/choice.ts), its
// wind and families are or-ed with their own, and their look is set aside while it plays. Only the clock is the
// story's to move: its time, whether it runs and its speed are recorded when the story starts and given back when it
// ends, moved on by the time that passed if the clock was running.

import { JulianDate } from "@cesium/core";
import type { CesiumWidget } from "@cesium/engine";
import { useCallback, useMemo, useRef, useState, type MutableRefObject } from "react";
import { latestReport } from "../events/track";
import type { Mode } from "../sentinel2/bands";
import type { FireTarget } from "../sentinel2/usePair";
import type { Chapter, Family } from "../stories/format";
import type { StoryHandle, StorySubject } from "../stories/handle";

type Deps = {
  viewer: CesiumWidget | null;
  refreshClock: () => void;
  clockWindow: { start: Date; stop: Date } | null;
  speed: number;
  playing: boolean;
  setSpeed: (speed: number) => void;
  setPlaying: (playing: boolean) => void;
};

export interface Telling {
  subject: StorySubject | null;
  /** The rows the chapter shows (the same array while its ids are the same). */
  layers: readonly string[];
  wind: boolean;
  families: { wants: readonly Family[]; shows: readonly Family[] };
  /** The chapter in words, for the live region the page keeps mounted. */
  status: string;
  /** A 10 m chapter's fire, as the fire's card looks for its pictures (the same box), and the view; null otherwise. */
  pairTarget: FireTarget | null;
  pairMode: Mode | null;
  /** Holds the clock at a moment (a 10 m picture's), if the clock's window reaches it; false if it does not. */
  holdClock: (ms: number) => boolean;
  /** Sets the clock to a stepped chapter's step, or a sweeping one's moment, and holds it there (the visitor's play
   * may have set it running). */
  stepClock: (ms: number) => void;
  /** A satellite's story paints the strips beneath the satellites, as their card does (globe/reveal.ts). */
  paint: boolean;
  handle: MutableRefObject<StoryHandle | null>;
  begin: (subject: StorySubject) => void;
  apply: (chapter: Chapter) => void;
  end: () => void;
  setStatus: (text: string) => void;
}

type GiveBack = { clockMs: number; multiplier: number; animate: boolean; speed: number; playing: boolean; wallMs: number };

const NONE: readonly string[] = [];
const sameIds = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i]);
/** The files a subject's story may tell of: fetched when it starts, so its chapters can be built. */
const WANTS: Readonly<Record<StorySubject["kind"], readonly Family[]>> = { wildfire: ["fires"], storm: ["cyclones"], satellite: [] };
const wantsOf = (s: StorySubject | null): readonly Family[] => (s ? WANTS[s.kind] : NONE as readonly Family[]);

export function useStory({ viewer, refreshClock, clockWindow, speed, playing, setSpeed, setPlaying }: Deps): Telling {
  const [subject, setSubject] = useState<StorySubject | null>(null);
  const [layers, setLayers] = useState<readonly string[]>(NONE);
  const [wind, setWind] = useState(false);
  const [shows, setShows] = useState<readonly Family[]>(NONE as readonly Family[]);
  const [status, setStatus] = useState("");
  const [picture, setPicture] = useState<Chapter["picture"] | null>(null);
  const handle = useRef<StoryHandle | null>(null);
  const giveBack = useRef<GiveBack | null>(null);
  // Between the end and the player's unmount a clock tick may still ask to hold the story's time: it is not held.
  const telling = useRef(false);

  const setClockTo = useCallback((ms: number) => {
    if (!viewer) return;
    const lo = clockWindow?.start.getTime() ?? Number.NEGATIVE_INFINITY, hi = clockWindow?.stop.getTime() ?? Number.POSITIVE_INFINITY;
    viewer.clock.currentTime = JulianDate.fromDate(new Date(Math.min(hi, Math.max(lo, ms))));
    refreshClock();
  }, [viewer, refreshClock, clockWindow]);

  const begin = useCallback((s: StorySubject) => {
    if (!viewer) return;
    // A second story started over a first keeps the first's record: what is given back is what the visitor had.
    telling.current = true;
    giveBack.current ??= {
      clockMs: JulianDate.toDate(viewer.clock.currentTime).getTime(), multiplier: viewer.clock.multiplier,
      animate: viewer.clock.shouldAnimate, speed, playing, wallMs: Date.now(),
    };
    setSubject(s);
    // Said while the player's own code loads; the player says what it gathers once it is in.
    setStatus("Loading the story.");
  }, [viewer, speed, playing]);

  const apply = useCallback((c: Chapter) => {
    setLayers((prev) => (sameIds(prev, c.layers) ? prev : [...c.layers]));
    setWind(c.wind ?? false);
    setPicture(c.picture ?? null);
    const families = c.families ?? [];
    setShows((prev) => (sameIds(prev, families) ? prev : [...families]));
    if (c.clock === "keep" || !viewer) return;
    setClockTo(c.clock.atMs);
    const runs = c.clock.speed !== undefined && c.clock.speed > 0;
    if (runs) { viewer.clock.multiplier = c.clock.speed as number; setSpeed(c.clock.speed as number); }
    viewer.clock.shouldAnimate = runs;
    setPlaying(runs);
  }, [viewer, setClockTo, setSpeed, setPlaying]);

  const end = useCallback(() => {
    const g = giveBack.current;
    giveBack.current = null;
    telling.current = false;
    setSubject(null);
    setLayers(NONE);
    setWind(false);
    setShows(NONE as readonly Family[]);
    setStatus("");
    setPicture(null);
    if (!g || !viewer) return;
    setClockTo(g.clockMs + (g.animate ? (Date.now() - g.wallMs) * g.multiplier : 0));
    viewer.clock.multiplier = g.multiplier;
    viewer.clock.shouldAnimate = g.animate;
    setSpeed(g.speed);
    setPlaying(g.playing);
  }, [viewer, setClockTo, setSpeed, setPlaying]);

  const holdClock = useCallback((ms: number) => {
    if (!viewer || (clockWindow && (ms < clockWindow.start.getTime() || ms > clockWindow.stop.getTime()))) return false;
    setClockTo(ms);
    viewer.clock.shouldAnimate = false;
    setPlaying(false);
    return true;
  }, [viewer, clockWindow, setClockTo, setPlaying]);

  // Set every frame while a chapter sweeps, so the panels' clock is left to its own sampling (useClockDate) rather than
  // re-rendering the page each frame.
  const stepClock = useCallback((ms: number) => {
    if (!viewer || !telling.current) return;
    const lo = clockWindow?.start.getTime() ?? Number.NEGATIVE_INFINITY, hi = clockWindow?.stop.getTime() ?? Number.POSITIVE_INFINITY;
    viewer.clock.currentTime = JulianDate.fromDate(new Date(Math.min(hi, Math.max(lo, ms))));
    viewer.clock.shouldAnimate = false;
    if (playing) setPlaying(false);
  }, [viewer, clockWindow, playing, setPlaying]);

  const event = picture && subject?.kind === "wildfire" ? subject.event : null;
  const pairTarget = useMemo<FireTarget | null>(() => {
    if (!event) return null;
    const r = latestReport(event);
    return { id: event.id, lat: r.lat, lon: r.lon, firstReport: event.reports[0].at };
  }, [event]);
  const pairMode: Mode | null = picture === "severity" ? "severity" : picture === "pair" ? "infrared" : null;

  const wantsKey = wantsOf(subject).join(",");
  const families = useMemo(() => ({ wants: wantsKey ? (wantsKey.split(",") as Family[]) : (NONE as readonly Family[]), shows }), [wantsKey, shows]);
  return { subject, layers, wind, families, status, pairTarget, pairMode, holdClock, stepClock, paint: subject?.kind === "satellite", handle, begin, apply, end, setStatus };
}
