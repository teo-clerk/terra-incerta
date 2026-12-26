// The browser can take a page's graphics context back (a GPU reset, memory running short, most often on a phone).
// CesiumJS 1.146 has nothing for it: a frame that meets the dead context stops the drawing behind a developer's error
// panel, and a restored context comes back empty, with nothing to send it the textures and shaders again, so the globe
// stays black. A loss is therefore final here: the drawing stops and the page says so (GlobeView.tsx).

import type { CesiumWidget } from "@cesium/engine";
import { useEffect, useState } from "react";

type Drawing = { canvas: EventTarget; useDefaultRenderLoop: boolean; isDestroyed: () => boolean };

/** Calls ``onLost`` at the globe's first lost context, after stopping its drawing. Returns what stops the watching. */
export function watchContextLoss(globe: Drawing, onLost: () => void): () => void {
  const { canvas } = globe;
  let lost = false;
  const handle = (event: Event) => {
    // Without this the browser never restores the context. Nothing here draws on a restored one.
    event.preventDefault();
    if (lost) return;
    lost = true;
    if (!globe.isDestroyed()) globe.useDefaultRenderLoop = false;
    onLost();
  };
  canvas.addEventListener("webglcontextlost", handle);
  return () => canvas.removeEventListener("webglcontextlost", handle);
}

/** Whether this globe has lost its graphics context. */
export function useContextLoss(viewer: CesiumWidget | null): boolean {
  const [lost, setLost] = useState<CesiumWidget | null>(null);
  useEffect(() => (viewer ? watchContextLoss(viewer, () => setLost(viewer)) : undefined), [viewer]);
  return viewer !== null && lost === viewer;
}
