// Split-flap text: a fixed row of character tiles. When the value changes, each changed tile riffles forward
// through a few characters before landing, staggered left to right, the way a Solari board settles. The motion
// is short (under half a second) and happens only on change; with reduced motion the new value appears at once.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const SEQUENCE = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:·.-+/%°";
const STEP_MS = 38;
const STAGGER_MS = 14;
/** A value that changes more often than this (a countdown with the clock at ×60) just lands: a board that
 * never stops riffling is noise, and the riffle is meant to mark a change worth noticing. */
const RIFFLE_MIN_INTERVAL_MS = 1_500;

const fit = (text: string, cells: number): string => text.toUpperCase().slice(0, cells).padEnd(cells, " ");

const reducedQuery = typeof window !== "undefined" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
const subscribe = (cb: () => void) => {
  reducedQuery?.addEventListener("change", cb);
  return () => reducedQuery?.removeEventListener("change", cb);
};
export const usePrefersReducedMotion = (): boolean => useSyncExternalStore(subscribe, () => reducedQuery?.matches ?? false, () => false);

function riffle(from: string, to: string, elapsed: number): { text: string; done: boolean } {
  let done = true;
  const out = Array.from(to, (ch, i) => {
    if (from[i] === ch) return ch;
    const steps = 3 + ((i * 7) % 4);
    const k = Math.floor((elapsed - i * STAGGER_MS) / STEP_MS);
    if (k >= steps) return ch;
    done = false;
    if (k < 0) return from[i];
    const start = Math.max(0, SEQUENCE.indexOf(from[i]));
    return SEQUENCE[(start + k + 1) % SEQUENCE.length];
  });
  return { text: out.join(""), done };
}

/** ``delay`` holds a riffle back, so a board settles row by row from the top. */
type Props = { text: string; cells: number; className?: string; label?: string; delay?: number };

export function FlapText({ text, cells, className, label, delay = 0 }: Props) {
  const target = fit(text, cells);
  const reduce = usePrefersReducedMotion();
  const [shown, setShown] = useState(target);
  const shownRef = useRef(target);
  const lastChange = useRef(Number.NEGATIVE_INFINITY);

  useEffect(() => {
    const from = shownRef.current;
    const now = performance.now();
    const frequent = now - lastChange.current < RIFFLE_MIN_INTERVAL_MS;
    lastChange.current = now;
    if (reduce || from === target || frequent) {
      shownRef.current = target;
      setShown(target);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const { text: next, done } = riffle(from, target, now - start - delay);
      shownRef.current = next;
      setShown(next);
      if (!done) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, reduce, delay]);

  return (
    <span className={className ? `flap ${className}` : "flap"}>
      <span className="visually-hidden">{label ?? text}</span>
      <span className="flap-cells" aria-hidden="true">
        {Array.from(shown, (ch, i) => <span key={i} className="flap-cell">{ch === " " ? " " : ch}</span>)}
      </span>
    </span>
  );
}
