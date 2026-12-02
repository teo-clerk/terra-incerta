// The Layers drawer's jump bar (docs/plans/2026-11-layer-picker.md, stage 2): one line of chips stuck to the drawer's
// top, each landing a place in the long list just under the bar, with the focus on it so Tab carries on from there.
// Only the drawer scrolls (scrollIntoView would also scroll the clipped column around it). The bar's height is written
// as --jumps-h on the drawer, whose scroll-padding keeps Tab and Shift+Tab from leaving the focus under the bar. A bar
// that would cover more than a quarter of the drawer (two lines at 400 % zoom) lets go: it sits at the list's top and
// scrolls away, keeps no room, and a chip lands its place at the drawer's very top.

import { useEffect, useRef, useState, type MutableRefObject, type RefObject } from "react";
import { afterGlide, barSticks, jumpTop, targetIdOf, type Jump } from "../layers/jumps";
import { usePrefersReducedMotion } from "../ui/motion";

/**
 * Measures the bar into --jumps-h on its drawer while it sticks, and says when it lets go (it would cover too much of
 * the drawer). Takes the room back on unmount: every tab shares the drawer.
 */
function useJumpsRoom(bar: RefObject<HTMLElement | null>): boolean {
  const [loose, setLoose] = useState(false);
  useEffect(() => {
    const element = bar.current;
    const drawer = element?.closest<HTMLElement>(".drawer");
    if (!element || !drawer || typeof ResizeObserver === "undefined") return;
    const write = () => {
      // offsetHeight, not the drawn box: the drawer scales in as it opens, and a scaled box reads short.
      const height = element.offsetHeight;
      const sticks = barSticks(height, drawer.clientHeight);
      if (sticks && height > 0) drawer.style.setProperty("--jumps-h", `${height}px`);
      else drawer.style.removeProperty("--jumps-h");
      setLoose(!sticks);
    };
    write();
    // The drawer too: its height changes with the window's, and with it how much of it the bar would cover.
    const watch = new ResizeObserver(write);
    watch.observe(element);
    watch.observe(drawer);
    return () => { watch.disconnect(); drawer.style.removeProperty("--jumps-h"); };
  }, [bar]);
  return loose;
}

/** Where the drawer must scroll for the place to sit just under the bar (or at the top, once the bar has let go),
 *  measured from where everything is now. */
function aimAt(nav: HTMLElement, drawer: HTMLElement, shown: HTMLElement): number {
  const containerTop = drawer.getBoundingClientRect().top + drawer.clientTop;
  return jumpTop({
    targetTop: shown.getBoundingClientRect().top,
    containerTop,
    scrollTop: drawer.scrollTop,
    barHeight: nav.hasAttribute("data-loose") ? 0 : nav.getBoundingClientRect().bottom - containerTop,
    scrollMax: drawer.scrollHeight - drawer.clientHeight,
  });
}

/**
 * Scrolls the drawer so the jump's place sits just under the bar, then focuses its row's switch or its heading. The
 * glide's watch is kept in `glide`, so a second press or the bar going away calls the first one's off.
 */
function land(nav: HTMLElement, jump: Jump, smooth: boolean, glide: MutableRefObject<AbortController | null>): void {
  glide.current?.abort();
  glide.current = null;
  const target = document.getElementById(targetIdOf(jump));
  const drawer = nav.closest<HTMLElement>(".drawer");
  if (!target || !drawer) return;
  // A row lands by its card's top, a section by its own, so the whole row or the heading shows under the bar.
  const shown = target.closest<HTMLElement>(".layer-card") ?? target.closest<HTMLElement>("section") ?? target;
  const aimed = aimAt(nav, drawer, shown);
  const glides = smooth && Math.abs(aimed - drawer.scrollTop) >= 1;
  drawer.scrollTo({ top: aimed, behavior: smooth ? "smooth" : "auto" });
  // A line above the place can change its height while the list glides (a frame's age ticking onto a second line), and
  // a glide still ends where it was first aimed. So once it ends, the place is aimed at again from where it is now,
  // unless the reader's own wheel, touch, press or key took the glide over first. A place no longer in the page (the
  // tab changed meanwhile) is left alone. Without scrollend the glide's own landing stays, a shift and all.
  if (glides && "onscrollend" in drawer) {
    glide.current = afterGlide(drawer, () => {
      if (shown.isConnected && nav.isConnected) drawer.scrollTo({ top: aimAt(nav, drawer, shown), behavior: "auto" });
    });
  }
  // A held switch is disabled and cannot take the focus, so the focus would stay where it was; no chip lands on one.
  target.focus({ preventScroll: true });
}

export function LayerJumps({ jumps }: { jumps: readonly Jump[] }) {
  const bar = useRef<HTMLElement>(null);
  const glide = useRef<AbortController | null>(null);
  const still = usePrefersReducedMotion();
  const loose = useJumpsRoom(bar);
  useEffect(() => () => glide.current?.abort(), []);
  if (!jumps.length) return null;
  return (
    <nav ref={bar} className="layer-jumps" aria-label="Jump to" data-loose={loose ? "" : undefined}>
      {jumps.map((jump) => (
        <button
          key={jump.id}
          type="button"
          className="layer-jump"
          // Its short name stays the visible word; the place it lands on (a heading, or a row's switch, whose name is
          // the row's title) is read as its description.
          aria-describedby={targetIdOf(jump)}
          onClick={() => { if (bar.current) land(bar.current, jump, !still, glide); }}
        >
          {jump.label}
        </button>
      ))}
    </nav>
  );
}
