// While a drawer is open the bottom-left corner is hidden and only the credits stay under the drawer, so the drawer may
// reach down to just above them. Their height changes with what is drawn (a Sentinel-2 scene adds its own line), so it
// is measured rather than assumed, and the globe page reads it as --credits-h.

import { useEffect, type RefObject } from "react";

export function useCreditsRoom(credits: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = credits.current;
    const page = element?.closest<HTMLElement>(".globe-wrap");
    if (!element || !page || typeof ResizeObserver === "undefined") return;
    // Hidden credits (a phone) measure 0: the page's own fallback then applies, not a drawer reaching the very edge.
    const write = () => {
      const height = Math.ceil(element.getBoundingClientRect().height);
      if (height > 0) page.style.setProperty("--credits-h", `${height}px`);
      else page.style.removeProperty("--credits-h");
    };
    write();
    const watch = new ResizeObserver(write);
    watch.observe(element);
    return () => {
      watch.disconnect();
      page.style.removeProperty("--credits-h");
    };
  }, [credits]);
}
