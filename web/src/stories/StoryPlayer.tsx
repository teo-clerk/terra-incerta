// The story player (fusion phase 6): a chunk of its own, loaded when the visitor presses "Play the story". It builds
// the story from today's data once that data is in (the fire detections for a wildfire, the clock's window), checks
// it against the rules (format.ts) and plays it; a story the rules refuse is not played, and the panel says why. A
// 10 m chapter waits for the visitor's yes and then its pictures (gate.ts), holds the clock at the picture after, and
// says what was found.

import type { CesiumWidget } from "@cesium/engine";
import { useEffect, useRef, useState, type MutableRefObject, type RefObject } from "react";
import { kindWord } from "../events/describe";
import { latestReport } from "../events/track";
import { fireSpan } from "../families/familySpans";
import type { CyclonesView } from "../cyclones/useCyclones";
import type { FiresView } from "../fires/useFires";
import type { Telling } from "../globe/useStory";
import type { Layer } from "../lib/types";
import { regionAround } from "../sentinel2/stac";
import type { PairView } from "../sentinel2/usePair";
import { boxText } from "../sentinel2/words";
import { Icon } from "../ui/Icon";
import { discBeside, pictureView, viewOver } from "./cameraPose";
import { satelliteStory } from "./satelliteStory";
import { storyProblems, type Story } from "./format";
import { pictureGate } from "./gate";
import type { StoryReport, StorySubject } from "./handle";
import type { PlaybackAction } from "./playback";
import { StoryPanel } from "./StoryPanel";
import { usePictureChapter } from "./usePictureChapter";
import { usePlayback } from "./usePlayback";
import { stormStory } from "./stormStory";
import { wildfireStory } from "./wildfireStory";

type Props = {
  viewer: CesiumWidget;
  telling: Pick<Telling, "apply" | "setStatus" | "handle" | "holdClock" | "stepClock">;
  subject: StorySubject;
  layers: readonly Layer[];
  /** The clock's window; null while the satellites that set it are still coming (``windowPending``), or if there are
   * none to set it. */
  clockWindow: { start: Date; stop: Date } | null;
  windowPending: boolean;
  fires: FiresView["storyFires"];
  cyclones: CyclonesView["storyCyclones"];
  reduceMotion: boolean;
  keyScope: (target: EventTarget | null) => boolean;
  onEnd: () => void;
  /** The 10 m pictures: whether the visitor agreed this visit, their yes and its withdrawal (the card's Stop sending
   * places), and the pair the page is finding. */
  picture: { asked: boolean; onAsk: () => void; onStop: () => void; view: PairView };
};

type Built = { story: Story; problems: string[] };

const GATHERING = "Gathering what the story is told from…";
const REPORT_BASE = { id: null, chapters: [], problems: [], note: null, index: 0, playing: false, ended: false, elapsedSec: 0, totalSec: 0, pose: null, gate: null };

type Gathered = { fires: FiresView["storyFires"]; cyclones: CyclonesView["storyCyclones"] };

/** The story's name and its kicker's word: the event's, or the satellite's. */
const titleOf = (s: StorySubject) => (s.kind === "satellite" ? s.satellite.record.name : s.event.title);
const kindOf = (s: StorySubject) => (s.kind === "satellite" ? "Satellite" : kindWord(s.event));

/** The story, once what it is built from has arrived; null until then. Its cameras are framed beside the panel on
 * this screen, measured now. */
function build(viewer: CesiumWidget, subject: StorySubject, gathered: Gathered, window: { startMs: number; stopMs: number } | null,
  layers: readonly Layer[], reduceMotion: boolean): Built | null {
  if (subject.kind === "satellite") {
    const story = satelliteStory(subject, { window, frame: (box) => viewOver(viewer, box), disc: (lat, lon) => discBeside(viewer, lat, lon), reduceMotion });
    return { story, problems: storyProblems(story, { layers, window }) };
  }
  if (subject.kind === "storm") {
    if (gathered.cyclones === "loading") return null;
    const cyclones = gathered.cyclones === "failed" ? null : gathered.cyclones;
    const story = stormStory(subject.event, { cyclones, window, nowMs: Date.now(), frame: (box) => viewOver(viewer, box), layers });
    return { story, problems: storyProblems(story, { layers, window }) };
  }
  const { fires } = gathered;
  if (fires === "loading") return null;
  const loaded = fires === "failed" ? null : fires;
  const at = latestReport(subject.event);
  const story = wildfireStory(subject.event, { fires: loaded, window, pictureView: pictureView(viewer, at.lat, at.lon) });
  const span = loaded ? fireSpan(loaded.fires, loaded.trueAt.getTime()) : null;
  const problems = storyProblems(story, { layers, window, spans: span ? { fires: { fromMs: span.fromMs, toMs: span.toMs } } : {} });
  return { story, problems };
}

export default function StoryPlayer({ viewer, telling, subject, layers, clockWindow, windowPending, fires, cyclones, reduceMotion, keyScope, onEnd, picture }: Props) {
  const { handle } = telling;
  // Built once: a feed refreshed while it plays does not rebuild the chapters under the visitor.
  const [built, setBuilt] = useState<Built | null>(null);
  if (!built && !windowPending) {
    const window = clockWindow ? { startMs: clockWindow.start.getTime(), stopMs: clockWindow.stop.getTime() } : null;
    const b = build(viewer, subject, { fires, cyclones }, window, layers, reduceMotion);
    if (b) setBuilt(b);
  }
  const report = useRef<StoryReport>({ ...REPORT_BASE, phase: "preparing" });
  const act = useRef<((a: PlaybackAction) => void) | null>(null);
  useEffect(() => {
    handle.current = { report: () => report.current, act: (a) => act.current?.(a) };
    return () => { handle.current = null; };
  }, [handle]);
  const panel = useRef<HTMLElement | null>(null);
  const kicker = `Story · ${kindOf(subject)}`;
  const title = titleOf(subject);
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
      <section ref={panel} className="story-panel" aria-label={`Story: ${title}`} tabIndex={-1}>
        <header className="story-head">
          <p className="story-kicker">{kicker}</p>
          <h2 className="story-title">{title}</h2>
          <button type="button" className="tile-button icon-only story-close" onClick={onEnd} aria-label="End the story" title="End the story (Escape)">
            <Icon name="close" size={16} />
          </button>
        </header>
        {/* Said by the page's own live region too (useStory.ts), which is mounted before this panel arrives. */}
        <p className="story-note">{refusal ?? GATHERING}</p>
      </section>
    );
  }
  return <Playing {...{ viewer, telling, subject, story: built.story, kicker, layers, reduceMotion, keyScope, onEnd, panel, report, act, picture }} />;
}

type PlayingProps = Pick<Props, "viewer" | "telling" | "subject" | "layers" | "reduceMotion" | "keyScope" | "onEnd" | "picture"> & {
  story: Story;
  kicker: string;
  panel: RefObject<HTMLElement | null>;
  report: MutableRefObject<StoryReport>;
  act: MutableRefObject<((a: PlaybackAction) => void) | null>;
};

function Playing({ viewer, telling, subject, story, kicker, layers, reduceMotion, keyScope, onEnd, panel, report, act, picture }: PlayingProps) {
  const { apply, setStatus, holdClock, stepClock } = telling;
  const { asked, onAsk, onStop, view } = picture;
  const severity = view.modes.includes("severity");
  const gateOf = (c: Story["chapters"][number]) => pictureGate(c, { asked, pair: view.state.kind, burn: view.burn.kind, severity });
  const playback = usePlayback({ viewer, story, reduceMotion, apply, setStatus, keyScope, panel, gateOf, stepClock });
  const { state, dispatch, totalSec, gate } = playback;
  // Only an event's story has 10 m chapters, over the box around its latest report.
  const at = subject.kind === "satellite" ? null : latestReport(subject.event);
  const box = at ? boxText(regionAround(at.lat, at.lon)) : "";
  const shown = usePictureChapter({ story, state, gate, view, box, holdClock, setStatus });
  const retry = shown?.retry === "search" ? view.retry : shown?.retry === "count" ? view.remeasure : null;
  const playButton = useRef<HTMLButtonElement | null>(null);
  // Once it plays, the focus comes to the play button, unless the visitor has put it somewhere else meanwhile.
  useEffect(() => {
    const active = document.activeElement;
    if (!active || active === document.body || panel.current?.contains(active)) playButton.current?.focus({ preventScroll: true });
  }, [panel]);
  useEffect(() => {
    act.current = dispatch;
    return () => { act.current = null; };
  }, [act, dispatch]);
  useEffect(() => {
    const c = story.chapters[state.index];
    report.current = {
      phase: "ready", id: story.id, chapters: story.chapters.map((x) => x.title), problems: [], note: story.note,
      index: state.index, playing: state.playing, ended: state.ended, elapsedSec: state.elapsedSec, totalSec,
      pose: "ride" in c.camera ? null : c.camera, gate,
    };
  });
  return <StoryPanel {...playback} story={story} kicker={kicker} rows={layers} panel={panel} playButton={playButton} onEnd={onEnd}
    picture={shown} onAsk={onAsk} onStop={onStop} onRetry={retry} />;
}
