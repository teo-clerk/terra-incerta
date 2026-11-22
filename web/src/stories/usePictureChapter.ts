// A 10 m chapter while it is shown (fusion phase 6, stage 2): its part of the panel (picturePart.ts), the clock held
// at the picture after once the pair is found (once each time the chapter is entered, so both pictures are drawn),
// and its words said by the page's live region as each arrives: the chapter's own text and what it sends once per
// visit, then only what changed, so a screen reader hears the explanation and is not read it again at every step.

import { useEffect, useRef } from "react";
import type { Story } from "./format";
import type { PictureGate } from "./gate";
import { picturePart, type PictureShown, type PictureView } from "./picturePart";
import type { PlaybackState } from "./playback";

type Args = {
  story: Story;
  state: PlaybackState;
  gate: PictureGate;
  view: PictureView & { state: { kind: string } };
  box: string;
  holdClock: (ms: number) => boolean;
  setStatus: (text: string) => void;
};

export function usePictureChapter({ story, state, gate, view, box, holdClock, setStatus }: Args): PictureShown | null {
  const { index, visit } = state;
  const shown = picturePart(story.chapters[index], { ended: state.ended, gate, view, box });

  const takenAfter = view.state.kind === "ready" ? view.state.after.scene.taken.getTime() : null;
  const heldFor = useRef(-1);
  useEffect(() => {
    if (!story.chapters[index].picture || takenAfter === null || heldFor.current === visit) return;
    heldFor.current = visit;
    holdClock(takenAfter);
  }, [story, index, visit, takenAfter, holdClock]);

  const ask = shown?.ask ?? null, sent = shown?.sent ?? null, line = shown?.line ?? "";
  const said = useRef({ visit: -1, sent: false });
  useEffect(() => {
    const now = ask ? `It asks before it shows them: ${ask}` : line;
    // On entering a chapter the playback says its words (usePlayback.ts) and this says them again with what it adds,
    // in the same moment, so only this is heard; anything this adds later is said alone.
    const entering = said.current.visit !== visit;
    if (entering) said.current = { visit, sent: false };
    if (!now) return;
    const c = story.chapters[index];
    const parts: string[] = [];
    if (entering) parts.push(`Chapter ${index + 1} of ${story.chapters.length}: ${c.title}. ${c.text}`);
    if (sent && !said.current.sent) {
      parts.push(sent);
      said.current = { visit, sent: true };
    }
    setStatus([...parts, now].join(" "));
  }, [ask, sent, line, visit, index, story, setStatus]);
  return shown;
}
