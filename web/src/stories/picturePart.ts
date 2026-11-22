// A 10 m chapter's part of the story's panel (fusion phase 6, stage 2), worked out from the chapter's gate and the
// pair the page is finding: the question in the fire card's words; once agreed, what the chapter sends (as the
// card says it after its yes, PictureRegion.tsx); then what the pictures showed, why there is none, or the burned
// area by class, with a way to try again after a failure.

import { pairAskText } from "../sentinel2/words";
import type { Mode } from "../sentinel2/bands";
import type { Chapter } from "./format";
import type { PictureGate } from "./gate";
import { pairLine, severityLine, type SeverityRow } from "./pictureWords";

export type PictureView = {
  state: Parameters<typeof pairLine>[0];
  burn: Parameters<typeof severityLine>[0];
  hidden: { after: boolean };
  /** The view drawn, and the views both pictures have the bands for. */
  mode: Mode;
  modes: readonly Mode[];
};

export type PictureShown = {
  /** The question, until it is answered. */
  ask: string | null;
  /** What the chapter sends, once agreed. */
  sent: string | null;
  line: string;
  rows: readonly SeverityRow[];
  retry: "search" | "count" | null;
};

/** The yes is the card's, so it lasts as the card's does. */
const YES_HOLDS = "Your yes lasts this visit, as on a fire's card: places and fires you open afterwards look for their own "
  + "pictures too, until you choose Stop sending places.";
const COUNTING = "Counting the burned area over the whole box…";
const NO_SEVERITY = "These pictures lack the bands burn severity needs (shortwave and narrow near-infrared light), so it is neither drawn nor counted.";
const HIDDEN_SEVERITY = " The clock cannot reach the moment the picture after was taken, so burn severity is not drawn; the count is from the pictures themselves.";

const sentText = (box: string) => `This chapter sends Element 84 Earth Search a box about 20 km across around the fire's last report (${box}), `
  + "as each place and fire you open this visit does; the parts of the pictures you look at are read from Amazon's servers.";

const shown = (sent: string, line: string, extra: Partial<PictureShown> = {}): PictureShown =>
  ({ ask: null, sent, line, rows: [], retry: null, ...extra });

/** Null for a chapter without pictures, and for a question left unanswered at the story's end (nothing is left to
 * show the pictures in). */
export function picturePart(chapter: Pick<Chapter, "picture">, { ended, gate, view, box }:
  { ended: boolean; gate: PictureGate; view: PictureView; box: string }): PictureShown | null {
  if (!chapter.picture || (ended && gate === "consent")) return null;
  if (gate === "consent") return { ask: `${pairAskText(box)} ${YES_HOLDS}`, sent: null, line: "", rows: [], retry: null };
  const sent = sentText(box);
  const { state, burn } = view;
  // Agreed, a search not yet started is about to: the gate waits for it, so the words say so.
  if (state.kind !== "ready") {
    return shown(sent, pairLine(state.kind === "idle" ? { kind: "searching" } : state, false), { retry: state.kind === "error" ? "search" : null });
  }
  if (chapter.picture === "pair") {
    // From what the pictures carry, not the view drawn now: just back from severity, that is still severity for a render.
    const drawn = view.modes.includes("infrared") ? "" : " These pictures lack the bands for infrared, so they are shown in true colour.";
    return shown(sent, `${pairLine(state, view.hidden.after)}${drawn}`);
  }
  if (!view.modes.includes("severity")) return shown(sent, NO_SEVERITY);
  if (burn.kind === "idle" || burn.kind === "measuring") return shown(sent, COUNTING);
  const sev = severityLine(burn);
  const hidden = burn.kind === "done" && view.hidden.after;
  // The classes' colours only while severity is drawn; hidden, the line still gives the count in words.
  return shown(sent, `${sev.text}${hidden ? HIDDEN_SEVERITY : ""}`, { rows: hidden ? [] : sev.rows, retry: burn.kind === "error" ? "count" : null });
}
