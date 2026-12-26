// Runs the guided tour of the page (tutorial.ts, Tutorial.tsx). It starts by itself on a first visit that came to the
// landing globe, once, and again whenever the address asks (#/?tutorial=1, from About). Next and Back walk its steps,
// opening the Layers drawer for the step that shows a layer's row. It never holds the visitor: opening a card or
// playing a story ends it quietly. However it ends it is remembered, so it does not start by itself again.
// On a first visit, finishing leads on to the welcome's three doors; skipping goes straight to the globe.

import { useCallback, useEffect, useRef, useState } from "react";
import { preloadDrawer } from "./lazyParts";
import type { Drawer } from "./reveal";
import { isFirstVisit, isTutorialSeen, pageStore, rememberTutorial } from "./storyMemory";
import { namesSomething, parseTutorialLink, STEPS } from "./tutorial";

interface Deps {
  /** The landing view: no card, drawer, story or message in the way. */
  landing: boolean;
  /** A card is asked for (its subject may still be loading). */
  selecting: boolean;
  /** The visitor opened a card, or a story plays. */
  taken: boolean;
  drawer: Drawer | null;
  showDrawer: (d: Drawer) => void;
  /** Closes the drawer as the visitor would, with its exit. */
  leaveDrawer: () => void;
  /** Closes the drawer now, without its exit. */
  closeDrawer: () => void;
  /** Makes way for an address pasted into the open page: closes what is open and ends a story. */
  makeWay: () => void;
  /** Ends a first visit, if this is one. */
  endFirstVisit: () => void;
  focusGlobe: () => void;
}

/** ``waiting`` until the landing view shows; then the step's index; null when there is no tour. */
type Stage = "waiting" | number | null;

export interface TutorialRun {
  /** The step shown, or null. */
  step: number | null;
  /** Shown, or about to be: the welcome and the day's story wait for it to end. */
  on: boolean;
  next: () => void;
  back: () => void;
  skip: () => void;
  /** The open drawer is one the visitor opened, not the tour: it is theirs to close. */
  theirDrawer: boolean;
  /** Its code did not arrive, or the globe it is about stopped: it gives way without being remembered, so the next visit
   * tries again. */
  lost: () => void;
}

function firstStage(): Stage {
  const { hash } = window.location;
  if (parseTutorialLink(hash)) return "waiting";
  const store = pageStore();
  return isFirstVisit(store) && !isTutorialSeen(store) && !namesSomething(hash) ? "waiting" : null;
}

export function useTutorial(d: Deps): TutorialRun {
  // Read while rendering: the first effects put the page's own address back (selection.ts).
  const [stage, setStage] = useState<Stage>(firstStage);
  if (stage === "waiting" && d.landing && !d.selecting) setStage(0);
  const step = typeof stage === "number" ? stage : null;

  const makeWay = useRef(d.makeWay);
  useEffect(() => { makeWay.current = d.makeWay; });
  useEffect(() => {
    const onHash = () => {
      if (!parseTutorialLink(window.location.hash)) return;
      window.history.replaceState(null, "", "#/");
      makeWay.current();
      setStage("waiting");
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const { taken } = d;
  useEffect(() => {
    if (!taken || stage === null) return;
    if (stage !== "waiting") rememberTutorial(pageStore());
    setStage(null);
  }, [taken, stage]);

  // The drawer's code, fetched a step ahead of the step that opens it.
  const nearEvidence = step !== null && STEPS[step + 1] === "evidence";
  useEffect(() => { if (nearEvidence) preloadDrawer("layers"); }, [nearEvidence]);

  // Whether the tour opened the Layers drawer itself: only then does it close it.
  const [opened, setOpened] = useState(false);
  const ours = opened && d.drawer === "layers";
  const go = (to: number) => {
    setStage(to);
    if (STEPS[to] === "evidence") {
      setOpened(d.drawer !== "layers");
      d.showDrawer("layers");
    } else {
      setOpened(false);
      if (ours) d.leaveDrawer();
    }
  };
  const finish = () => {
    rememberTutorial(pageStore());
    setStage(null);
    // The welcome's doors take the card's place on a first visit, and the focus with it (once a list the visitor
    // opened is closed).
    requestAnimationFrame(() => {
      const doors = document.querySelector<HTMLElement>(".welcome");
      if (doors) doors.focus({ preventScroll: true });
      else d.focusGlobe();
    });
  };
  const skip = () => {
    if (step === null) return;
    rememberTutorial(pageStore());
    setStage(null);
    if (ours) d.closeDrawer();
    d.endFirstVisit();
    d.focusGlobe();
  };
  const next = () => { if (step !== null) { if (step + 1 < STEPS.length) go(step + 1); else finish(); } };
  const back = () => { if (step) go(step - 1); };
  const lost = useCallback(() => setStage(null), []);
  return { step, on: stage !== null, next, back, skip, theirDrawer: d.drawer !== null && !ours, lost };
}
