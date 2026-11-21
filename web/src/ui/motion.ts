// Whether the visitor asked their system for less motion. Every animation on the page reads this one hook, so the
// rule holds everywhere: with reduced motion, a change appears at once (or cross-fades) instead of travelling.

import { useSyncExternalStore } from "react";

const reducedQuery = typeof window !== "undefined" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

const subscribe = (onChange: () => void): (() => void) => {
  reducedQuery?.addEventListener("change", onChange);
  return () => reducedQuery?.removeEventListener("change", onChange);
};

export const usePrefersReducedMotion = (): boolean =>
  useSyncExternalStore(subscribe, () => reducedQuery?.matches ?? false, () => false);
