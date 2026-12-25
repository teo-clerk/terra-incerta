// The guided tour of the page itself (useTutorial.ts runs it): a ring round the real control each step is about, and a
// small card beside it that says what it does. Nothing is dimmed or blocked: the ring lets every press through, and
// the globe and the controls keep working. The ring and the card are placed from where things are on screen now
// (tutorialPlace.ts), and placed again when a window, a list, a scroll or an opening drawer moves them.

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { ONE_SHEET_QUERY } from "./flight";
import { STEPS, type StepId } from "./tutorial";
import { atRest, clip, EASY_CARD_H, grow, partThatFits, placeCard, type Box, type Placed } from "./tutorialPlace";

export interface TutorialProps {
  step: number;
  /** How many times faster than life the clock runs; 1 or less says nothing. */
  speed: number;
  /** The layer whose picture is on view: its row is the one shown. */
  layer: string | null;
  onNext: () => void;
  onBack: () => void;
  onSkip: () => void;
  /** + and − zoom from the card too, which holds the focus while it says they do. */
  onZoom: (direction: 1 | -1) => void;
  /** Used only by its stand-in, when this file did not arrive (lazyParts.ts). */
  onLost: () => void;
}

const RING_OUT = 3;
const RING_IN = -6;
const EDGE = 8;

function words(id: StepId, narrow: boolean, speed: number): { title: string; text: string[] } {
  switch (id) {
    case "globe": return { title: "Turn the globe", text: [
      `Drag to turn the Earth; ${narrow ? "scroll or pinch" : "scroll, pinch or press + and −"} to come closer. ${narrow ? "Touch" : "Click"} a place, a satellite or, once you are closer, an event to open its card.`,
      `Each dot is a satellite that observes the Earth, placed by its latest orbit data. The dark side is night.${speed > 1 ? ` Time runs ${speed} times faster than life.` : ""}`] };
    case "layers": return { title: "Choose what you see", text: [
      "Layers switches pictures, measurements, names and borders on and off. They stack: one measurement at a time is drawn over the picture, and each picture or measurement has its own opacity."] };
    case "evidence": return { title: "How sure, and from where", text: [
      "Each layer has its date and a badge, such as official, own model or forecast.",
      "“What it is, and how sure” names who made it and its licence. Past its refresh a layer is marked Stale, and a known limit is said plainly."] };
    case "search": return { title: "Find a place", text: [
      "Type a town's name: what you type stays in this browser. Pick one and the globe flies there and opens its card, with the next satellite passes and, if you ask for it, the newest clear picture."] };
    case "satellites": return { title: "Meet the satellites", text: [
      "The list says what each satellite is doing now. Open one to see what it is for and how high and fast it flies, or to ride along with it.",
      "You can replay this guided tour from About."] };
  }
}

const boxOf = (el: Element, from: DOMRect): Box => {
  const r = el.getBoundingClientRect();
  return { left: r.left - from.left, top: r.top - from.top, width: r.width, height: r.height };
};

/** How much of the drawer's top the jump bar covers: nothing once it has let go (LayerJumps.tsx). */
const barHeight = (drawer: HTMLElement): number => drawer.querySelector<HTMLElement>(".layer-jumps:not([data-loose])")?.offsetHeight ?? 0;

/** Where the drawer stands once it has opened. It slides or grows in, and the ring should not wait for that nor follow
 * it: a phone's sheet rests on the window's foot, a wide window's drawer in its column. */
const restOf = (drawer: HTMLElement, column: Box, view: Box, narrow: boolean): Box => ({
  left: narrow ? view.left : column.left + drawer.offsetLeft, top: narrow ? view.height - drawer.offsetHeight : column.top + drawer.offsetTop,
  width: drawer.offsetWidth, height: drawer.offsetHeight });

/** Puts a row just under the drawer's jump bar, scrolling the drawer alone (LayerJumps.tsx says why), and returns where
 * that left it. A drawer still growing in is drawn smaller than it is, so the drawn distance is scaled back. */
function bringUp(drawer: HTMLElement, row: Element): number {
  const drawn = drawer.getBoundingClientRect();
  const scale = drawn.height / drawer.offsetHeight || 1;
  drawer.scrollTop += (row.getBoundingClientRect().top - drawn.top) / scale - barHeight(drawer) - RING_OUT - 1;
  return drawer.scrollTop;
}

interface View { ring: Box | null; card: Placed }

/** Where the step's ring and card go now. */
function useView(card: RefObject<HTMLElement | null>, id: StepId, layer: string | null): View | null {
  const [view, setView] = useState<View | null>(null);
  const onView = useRef(layer);
  useEffect(() => { onView.current = layer; });

  useLayoutEffect(() => {
    const wrap = card.current?.closest<HTMLElement>(".globe-wrap");
    const column = wrap?.querySelector<HTMLElement>(".hud-top");
    const foot = wrap?.querySelector<HTMLElement>(".hud-foot");
    if (!wrap || !column || !foot) return;
    // The row is chosen once, when the drawer has it: the picture on view changes as night comes round.
    let row: Element | null = null;
    let home = 0;
    let bar = 0;
    let watched: Element | null = null;
    let frame = 0;

    const target = (): Element | null => {
      const tab = (name: string) => wrap.querySelector(`.hud-tab[data-tab="${name}"]`);
      if (id === "globe") return wrap.querySelector(".globe");
      if (id === "search") return wrap.querySelector(".search-field");
      if (id !== "evidence") return tab(id);
      if (!row?.isConnected) {
        const list = wrap.querySelector<HTMLElement>("#drawer");
        const own = onView.current ? document.getElementById(`layer-${onView.current}`) : null;
        row = own?.closest(".layer-card") ?? list?.querySelector(".layer-card") ?? null;
        if (list && row) { home = bringUp(list, row); bar = barHeight(list); }
      } else {
        // The bar has just let go, or taken hold: the row is brought up again, unless the visitor has scrolled since.
        const list = row.closest<HTMLElement>("#drawer");
        if (list && barHeight(list) !== bar) {
          if (list.scrollTop === home) home = bringUp(list, row);
          bar = barHeight(list);
        }
      }
      return row ?? tab("layers");
    };

    const measure = () => {
      const el = card.current;
      const at = target();
      const body = el?.querySelector<HTMLElement>(".tutorial-body");
      if (!el || !body) return;
      if (at !== watched) {
        if (watched) sizes.unobserve(watched);
        if (at) sizes.observe(at);
        watched = at;
      }
      const from = wrap.getBoundingClientRect();
      const narrow = window.matchMedia(ONE_SHEET_QUERY).matches;
      const header = document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? from.top;
      const sky: Box = { left: 0, top: header - from.top, width: from.width, height: from.bottom - header };
      const drawer = at?.closest<HTMLElement>("#drawer") ?? null;
      const stand = boxOf(column, from);
      const list = drawer && restOf(drawer, stand, { left: 0, top: 0, width: from.width, height: from.height }, narrow);
      const standing = (el: Element): Box => (drawer && list ? atRest(boxOf(el, from), boxOf(drawer, from), list) : boxOf(el, from));
      // The keys, the caption and the credits at the foot stay in sight; on a phone an open sheet takes their place.
      const left = stand.left;
      const low = boxOf(foot, from);
      const sheet = narrow && wrap.querySelector("#drawer") !== null;
      const floor = low.height > 0 && !sheet && (narrow || id === "globe") ? low.top - EDGE : from.height - EDGE;
      // Over a list the visitor opened on a phone it draws in to its buttons: the list is what they are reading.
      const top = sheet && id !== "evidence" ? Math.max(sky.top + EDGE, floor - EASY_CARD_H) : sky.top + EDGE;
      const area: Box = { left, top, width: from.width - 2 * left, height: floor - top };
      // The card keeps clear of where the row was brought to, so it holds still while the list is scrolled.
      const rest = (b: Box): Box => (drawer ? { ...b, top: b.top + drawer.scrollTop - home } : b);
      const title = at?.querySelector(".layer-title");
      const parts = (at ? [at, ...(narrow && title ? [title] : [])] : []).map(standing);
      const box = parts.length ? parts[partThatFits(parts.map(rest), area)] : null;

      let ring = box;
      if (box && list) {
        ring = clip(box, { ...list, top: list.top + bar, height: list.height - bar });
      }
      if (ring) ring = clip(id === "globe" ? grow(clip(ring, sky) ?? sky, RING_IN) : grow(ring, RING_OUT), sky);
      const placed = placeCard({ target: id === "globe" || !box ? null : rest(box), column: stand, area, narrow,
        natural: el.offsetHeight - body.clientHeight + body.scrollHeight });
      const next: View = { ring, card: placed };
      setView((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
    };
    // On the next frame, once however many things moved: a card resized inside a resize observer would loop.
    const soon = () => { frame ||= requestAnimationFrame(() => { frame = 0; measure(); }); };
    const turned = () => { row = null; soon(); };

    const sizes = new ResizeObserver(soon);
    for (const el of [wrap, column, foot, card.current]) if (el) sizes.observe(el);
    // A list that arrives, a tab that gains a mark.
    const changes = new MutationObserver(soon);
    changes.observe(column, { childList: true, subtree: true });
    window.addEventListener("resize", turned);
    wrap.addEventListener("scroll", soon, true);
    wrap.addEventListener("animationend", soon);
    measure();
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      changes.disconnect();
      window.removeEventListener("resize", turned);
      wrap.removeEventListener("scroll", soon, true);
      wrap.removeEventListener("animationend", soon);
    };
  }, [card, id]);
  return view;
}

export default function Tutorial({ step, speed, layer, onNext, onBack, onSkip, onZoom }: TutorialProps) {
  const card = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const id = STEPS[step];
  const view = useView(card, id, layer);
  const { title, text } = words(id, window.matchMedia(ONE_SHEET_QUERY).matches, speed);

  // The focus comes to the card when nothing else holds it: at the start, and when the pressed button is gone (Back,
  // on the first step). A visitor already typing in the search is left there. Next and Back keep it as steps change,
  // and the new words are spoken by the live region round them.
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
    const held = document.activeElement;
    if (!held || held === document.body) card.current?.focus({ preventScroll: true });
  }, [step]);

  const tryIt = () => card.current?.closest(".globe-wrap")?.querySelector<HTMLElement>(".search input")?.focus({ preventScroll: true });

  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "+" || e.key === "=") onZoom(1);
    else if (e.key === "-" || e.key === "_") onZoom(-1);
  };

  return (
    <>
      {view?.ring && <div key={id} className={`tutorial-ring ring-${id}`} aria-hidden="true" style={view.ring} />}
      <section ref={card} className="tutorial" role="dialog" aria-modal="false" aria-label="Guided tour" aria-describedby="tutorial-words" tabIndex={-1} onKeyDown={onKey}
        style={view ? { left: view.card.left, top: view.card.top, bottom: "auto", maxHeight: view.card.maxHeight } : undefined}>
        <div ref={body} className="tutorial-body" tabIndex={view?.card.scrolls ? 0 : undefined}>
          <div id="tutorial-words" className="tutorial-words" aria-live="polite" aria-atomic="true">
            <p className="tutorial-count">{`Step ${step + 1} of ${STEPS.length}`}</p>
            <h2 className="tutorial-title">{title}</h2>
            {text.map((t) => <p key={t} className="tutorial-text">{t}</p>)}
          </div>
          {id === "search" && <button type="button" className="tile-button" onClick={tryIt}>Try it</button>}
        </div>
        <div className="tutorial-actions">
          <button type="button" className="tile-button tutorial-skip" onClick={onSkip}>Skip</button>
          {step > 0 && <button type="button" className="tile-button" onClick={onBack}>Back</button>}
          <button type="button" className="sign-button small tutorial-next" onClick={onNext}>{step + 1 < STEPS.length ? "Next" : "Finish"}</button>
        </div>
      </section>
    </>
  );
}
