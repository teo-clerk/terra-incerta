// Panels leave the way they came: the card and the drawers shrink back toward where they grew from (scale 0.96 and a
// fade, styles/card.css and styles/globe.css) before they are taken away. The close waits for that animation; with
// reduced motion there is none, and the close is immediate.

import { useCallback, useEffect, useRef, useState } from "react";
import { usePrefersReducedMotion } from "./motion";

/** How long a leaving panel stays: the stylesheet's exit (--exit, 180 ms) and a frame to spare. */
export const EXIT_MS = 200;

/** One pending close at a time: starting again replaces it, cancelling drops it. */
export function exitTimer(ms: number): { start: (done: () => void) => void; cancel: () => void; readonly pending: boolean } {
  let id: ReturnType<typeof setTimeout> | null = null;
  const cancel = () => {
    if (id !== null) clearTimeout(id);
    id = null;
  };
  return {
    start: (done) => {
      cancel();
      id = setTimeout(() => { id = null; done(); }, ms);
    },
    cancel,
    get pending() { return id !== null; },
  };
}

/**
 * A panel's close, played as an exit: ``leave`` marks the panel leaving and runs ``close`` once the animation has
 * played (at once with reduced motion). Whenever ``panel`` changes (another card or drawer opened meanwhile) the
 * pending close is dropped, so it can never close what replaced the panel; ``stay`` drops it too, for the same panel
 * asked for again while it leaves. A second ``leave`` while leaving changes nothing.
 */
export function useExit(panel: string | null, close: () => void): { leaving: boolean; leave: () => void; stay: () => void } {
  const reduce = usePrefersReducedMotion();
  const timer = useRef<ReturnType<typeof exitTimer> | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  useEffect(() => {
    timer.current = exitTimer(EXIT_MS);
    return () => timer.current?.cancel();
  }, []);
  useEffect(() => {
    timer.current?.cancel();
    setLeaving(null);
  }, [panel]);
  const leave = useCallback(() => {
    if (reduce || panel === null || !timer.current) { close(); return; }
    if (timer.current.pending) return;
    setLeaving(panel);
    timer.current.start(() => { setLeaving(null); close(); });
  }, [reduce, panel, close]);
  const stay = useCallback(() => {
    timer.current?.cancel();
    setLeaving(null);
  }, []);
  return { leaving: leaving !== null && leaving === panel, leave, stay };
}
