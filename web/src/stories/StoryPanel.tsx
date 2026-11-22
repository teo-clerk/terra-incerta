// The story's panel (fusion phase 6): the chapter in words, where its evidence comes from and how sure it is, a bar
// of chapters that fills as it plays (each part a button to that chapter), and play, pause, previous and next. Laid
// out only: the playback is usePlayback.ts's. The chapter's words are announced by the page's own live region. A 10 m
// chapter adds its question (in the fire card's words), or what its pictures showed and the colours of the classes.

import type { Dispatch, RefObject } from "react";
import { Icon } from "../ui/Icon";
import type { Story } from "./format";
import type { PictureShown } from "./picturePart";
import type { PlaybackAction, PlaybackState } from "./playback";
import { chapterTiming, type Timed } from "./timeline";
import { confidenceWords, elapsedWords, sourceLine } from "./words";

type Props = {
  story: Story;
  kicker: string;
  rows: readonly { id: string; title: string }[];
  state: PlaybackState;
  dispatch: Dispatch<PlaybackAction>;
  timed: readonly Timed[];
  totalSec: number;
  panel: RefObject<HTMLElement | null>;
  playButton: RefObject<HTMLButtonElement | null>;
  onEnd: () => void;
  picture: PictureShown | null;
  onAsk: () => void;
  onStop: () => void;
  onRetry: (() => void) | null;
};

export function StoryPanel({ story, kicker, rows, state, dispatch, timed, totalSec, panel, playButton, onEnd, picture, onAsk, onStop, onRetry }: Props) {
  // A button that goes once pressed hands the focus to the play button rather than letting it fall to the page.
  const thenFocusPlay = (f: () => void) => () => { f(); requestAnimationFrame(() => playButton.current?.focus({ preventScroll: true })); };
  const { index, playing, ended, elapsedSec } = state;
  const chapter = story.chapters[index];
  const sure = confidenceWords(chapter.confidence);
  const time = elapsedWords(elapsedSec, totalSec);
  const playLabel = playing ? "Pause the story" : ended ? "Play the story again" : "Play the story";
  return (
    <section ref={panel} className="story-panel" aria-label={`Story: ${story.title}`} tabIndex={-1}>
      <header className="story-head">
        <p className="story-kicker">{kicker}</p>
        <h2 className="story-title">{story.title}</h2>
        <button type="button" className="tile-button icon-only story-close" onClick={onEnd} aria-label="End the story" title="End the story (Escape)">
          <Icon name="close" size={16} />
        </button>
      </header>
      <ol className="story-bar" aria-label="Chapters">
        {story.chapters.map((c, i) => {
          const t = chapterTiming(timed, i);
          const length = Math.max(0.001, t.endSec - t.startSec);
          const fill = i < index || ended ? 1 : i > index ? 0 : Math.min(1, Math.max(0, (elapsedSec - t.startSec) / length));
          return (
            <li key={`${i}-${c.title}`} style={{ flexGrow: length }}>
              <button type="button" className="story-part" aria-label={`Chapter ${i + 1}: ${c.title}`} aria-current={i === index ? "step" : undefined}
                onClick={() => dispatch({ type: "chapter", index: i })}>
                <span className="story-part-track"><span className="story-part-fill" style={{ transform: `scaleX(${fill})` }} /></span>
              </button>
            </li>
          );
        })}
      </ol>
      {/* The words scroll when they are taller than the panel may be (story.css), so the pictures stay in sight; a new
          chapter starts them at the top. */}
      <div className="story-body" key={state.visit}>
      <div className="story-chapter">
        <p className="story-count">{ended ? "The end of the story" : `Chapter ${index + 1} of ${story.chapters.length}`}</p>
        <h3 className="story-chapter-title">{chapter.title}</h3>
        {/* A 10 m chapter's finding comes first, then how it was made and its limits. */}
        {picture?.line && <p className="story-picture">{picture.line}</p>}
        {picture && picture.rows.length > 0 && (
          // The colours only: the line above gives each class's area in words.
          <ul className="story-classes" aria-hidden="true">
            {picture.rows.map((r) => <li key={r.label}><span className="ink" style={{ background: `rgb(${r.rgb.join(", ")})` }} />{r.label}</li>)}
          </ul>
        )}
        {picture && onRetry && (
          <div className="story-ask-actions"><button type="button" className="tile-button" onClick={thenFocusPlay(onRetry)}>Try again</button></div>
        )}
        <p className="story-text">{chapter.text}</p>
        <p className="story-source"><strong className="story-sure">{sure.word}</strong> {sure.rest} {sourceLine(chapter.source, rows)}</p>
      </div>
      {picture?.ask && (
        <div className="story-ask">
          <p className="story-ask-text">{picture.ask}</p>
          <div className="story-ask-actions">
            <button type="button" className="sign-button small" onClick={thenFocusPlay(onAsk)}>
              <Icon name="camera" size={18} /><span>Show the pictures</span>
            </button>
            <button type="button" className="tile-button" onClick={onEnd}>End the story here</button>
          </div>
        </div>
      )}
      {picture?.sent && (
        <p className="story-sent">
          {picture.sent}{" "}
          <button type="button" className="link-button" onClick={thenFocusPlay(onStop)}>Stop sending places</button>
        </p>
      )}
      {story.note && <p className="story-note">{story.note}</p>}
      </div>
      <div className="story-controls">
        <button type="button" className="tile-button icon-only" onClick={() => dispatch({ type: "previous" })} aria-label="Previous chapter" title="Previous chapter (←)">
          <Icon name="previous" size={18} />
        </button>
        <button ref={playButton} type="button" className="tile-button icon-only story-play" onClick={() => dispatch({ type: "toggle" })} aria-label={playLabel} title={`${playLabel} (Space)`}>
          <Icon name={playing ? "pause" : "play"} size={18} />
        </button>
        <button type="button" className="tile-button icon-only" onClick={() => dispatch({ type: "next" })} aria-label="Next chapter" title="Next chapter (→)">
          <Icon name="next" size={18} />
        </button>
        <span className="story-time"><span aria-hidden="true">{time.shown}</span><span className="visually-hidden">{time.spoken}</span></span>
        {ended && <button type="button" className="sign-button small story-done" onClick={onEnd}>Done</button>}
      </div>
    </section>
  );
}
