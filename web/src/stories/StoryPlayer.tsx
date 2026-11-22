// The story player (fusion phase 6): a chunk of its own, loaded when the visitor presses "Play the story". It builds
// the story from today's data once that data is in (the fire detections for a wildfire, the clock's window), checks
// it against the rules (format.ts) and plays it; a story the rules refuse is not played, and the panel says why.

import type { CesiumWidget } from "@cesium/engine";
import { useEffect, useRef, useState, type MutableRefObject, type RefObject } from "react";
import { kindWord } from "../events/describe";
import { fireSpan } from "../families/familySpans";
import type { FiresView } from "../fires/useFires";
import type { Telling } from "../globe/useStory";
import type { Layer } from "../lib/types";
import { Icon } from "../ui/Icon";
import { storyProblems, type Story } from "./format";
import type { StoryReport, StorySubject } from "./handle";
import type { PlaybackAction } from "./playback";
import { StoryPanel } from "./StoryPanel";
import { usePlayback } from "./usePlayback";
import { wildfireStory } from "./wildfireStory";

type Props = {
  viewer: CesiumWidget;
  telling: Pick<Telling, "apply" | "setStatus" | "handle">;
  subject: StorySubject;
  layers: readonly Layer[];
  /** The clock's window; null while the satellites that set it are still coming (``windowPending``), or if there are
   * none to set it. */
  clockWindow: { start: Date; stop: Date } | null;
  windowPending: boolean;
  fires: FiresView["storyFires"];
  reduceMotion: boolean;
  keyScope: (target: EventTarget | null) => boolean;
  onEnd: () => void;
};

type Built = { story: Story; problems: string[] };

const GATHERING = "Gathering what the story is told from…";
const REPORT_BASE = { id: null, chapters: [], problems: [], note: null, index: 0, playing: false, ended: false, elapsedSec: 0, totalSec: 0, pose: null };

/** The story, once what it is built from has arrived; null until then. */
function build(subject: StorySubject, fires: FiresView["storyFires"], window: { startMs: number; stopMs: number } | null, layers: readonly Layer[]): Built | null {
  if (fires === "loading") return null;
  const loaded = fires === "failed" ? null : fires;
  const story = wildfireStory(subject.event, { fires: loaded, window });
  const span = loaded ? fireSpan(loaded.fires, loaded.trueAt.getTime()) : null;
  const problems = storyProblems(story, { layers, window, spans: span ? { fires: { fromMs: span.fromMs, toMs: span.toMs } } : {} });
  return { story, problems };
}

export default function StoryPlayer({ viewer, telling, subject, layers, clockWindow, windowPending, fires, reduceMotion, keyScope, onEnd }: Props) {
  const { handle } = telling;
  // Built once: a feed refreshed while it plays does not rebuild the chapters under the visitor.
  const [built, setBuilt] = useState<Built | null>(null);
  if (!built && !windowPending) {
    const window = clockWindow ? { startMs: clockWindow.start.getTime(), stopMs: clockWindow.stop.getTime() } : null;
    const b = build(subject, fires, window, layers);
    if (b) setBuilt(b);
  }
  const report = useRef<StoryReport>({ ...REPORT_BASE, phase: "preparing" });
  const act = useRef<((a: PlaybackAction) => void) | null>(null);
  useEffect(() => {
    handle.current = { report: () => report.current, act: (a) => act.current?.(a) };
    return () => { handle.current = null; };
  }, [handle]);
  const panel = useRef<HTMLElement | null>(null);
  const kicker = `Story · ${kindWord(subject.event)}`;
  const waiting = !built || built.problems.length > 0;
  const refusal = built && built.problems.length > 0 ? `This story can't be played as it stands: ${built.problems.join("; ")}.` : null;
  const { setStatus } = telling;
  // The press that started the story took its button away: the focus comes to the story's panel while it gathers
  // its data, and to its play button once it plays (the playing part does that; it is not taken back here).
  useEffect(() => { if (waiting) panel.current?.focus({ preventScroll: true }); }, [waiting]);
  // While playing, the playing part writes the report and the words (its effects run before this one).
  useEffect(() => {
    if (!waiting) return;
    report.current = built ? { ...REPORT_BASE, phase: "refused", id: built.story.id, problems: built.problems } : { ...REPORT_BASE, phase: "preparing" };
    setStatus(refusal ?? GATHERING);
  });
  if (waiting) {
    return (
      <section ref={panel} className="story-panel" aria-label={`Story: ${subject.event.title}`} tabIndex={-1}>
        <header className="story-head">
          <p className="story-kicker">{kicker}</p>
          <h2 className="story-title">{subject.event.title}</h2>
          <button type="button" className="tile-button icon-only story-close" onClick={onEnd} aria-label="End the story" title="End the story (Escape)">
            <Icon name="close" size={16} />
          </button>
        </header>
        {/* Said by the page's own live region too (useStory.ts), which is mounted before this panel arrives. */}
        <p className="story-note">{refusal ?? GATHERING}</p>
      </section>
    );
  }
  return <Playing {...{ viewer, telling, story: built.story, kicker, layers, reduceMotion, keyScope, onEnd, panel, report, act }} />;
}

type PlayingProps = Pick<Props, "viewer" | "telling" | "layers" | "reduceMotion" | "keyScope" | "onEnd"> & {
  story: Story;
  kicker: string;
  panel: RefObject<HTMLElement | null>;
  report: MutableRefObject<StoryReport>;
  act: MutableRefObject<((a: PlaybackAction) => void) | null>;
};

function Playing({ viewer, telling, story, kicker, layers, reduceMotion, keyScope, onEnd, panel, report, act }: PlayingProps) {
  const { apply, setStatus } = telling;
  const playback = usePlayback({ viewer, story, reduceMotion, apply, setStatus, keyScope, panel });
  const { state, dispatch, totalSec } = playback;
  const playButton = useRef<HTMLButtonElement | null>(null);
  useEffect(() => { playButton.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    act.current = dispatch;
    return () => { act.current = null; };
  }, [act, dispatch]);
  useEffect(() => {
    const c = story.chapters[state.index];
    report.current = {
      phase: "ready", id: story.id, chapters: story.chapters.map((x) => x.title), problems: [], note: story.note,
      index: state.index, playing: state.playing, ended: state.ended, elapsedSec: state.elapsedSec, totalSec,
      pose: "ride" in c.camera ? null : c.camera,
    };
  });
  return <StoryPanel {...playback} story={story} kicker={kicker} rows={layers} panel={panel} playButton={playButton} onEnd={onEnd} />;
}
