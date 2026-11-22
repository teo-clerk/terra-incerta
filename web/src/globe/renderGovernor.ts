// Draw only when something changes (phase 2, stage 6): Cesium's request-render mode, woken coarsely rather than call
// by call. The scene draws by itself on camera moves, tile loads and a changed clock time (so a running clock draws
// every frame). It is woken for a tail of frames (renderHolds.ts) by any input on the page, by Cesium's own events
// for layers, tiles, entities and the end of a camera move, and by the globe view after each of its renders, which
// covers whatever the page's state changes. An animation that changes the picture every frame holds it awake.
// Idea from God's Eye View: src/renderGovernor.js.

import type { CesiumWidget } from "@cesium/engine";
import { ASLEEP, drew, held, wantsFrame, woken, type Wakefulness } from "./renderHolds";

export interface Governor {
  /** Something changed the picture: draw for a short tail of frames. */
  wake: () => void;
  /** ``owner`` changes the picture every frame while ``on``. */
  hold: (owner: string, on: boolean) => void;
  stop: () => void;
}

const INPUT_EVENTS = ["pointermove", "pointerdown", "pointerup", "wheel", "keydown", "keyup", "touchstart", "touchmove"] as const;
const governors = new WeakMap<CesiumWidget, Governor>();

/** The governor of this globe, if it has one. */
export const governorOf = (viewer: CesiumWidget | null): Governor | null => (viewer ? governors.get(viewer) ?? null : null);

export function governRendering(viewer: CesiumWidget, now: () => number = () => performance.now()): Governor {
  const { scene } = viewer;
  let state: Wakefulness = ASLEEP;
  const wake = () => {
    state = woken(state, now());
    if (!viewer.isDestroyed()) scene.requestRender();
  };
  scene.requestRenderMode = true;
  // Any change of the clock's time draws (the default, said here because a running clock depends on it).
  scene.maximumRenderTimeChange = 0;
  const layers = viewer.imageryLayers;
  const removers: (() => void)[] = [
    // preUpdate runs every animation frame, drawn or not; postRender only after a drawn one.
    scene.preUpdate.addEventListener(() => { if (wantsFrame(state, now())) scene.requestRender(); }),
    scene.postRender.addEventListener(() => { state = drew(state); }),
    viewer.camera.moveEnd.addEventListener(wake),
    layers.layerAdded.addEventListener(wake),
    layers.layerRemoved.addEventListener(wake),
    layers.layerMoved.addEventListener(wake),
    layers.layerShownOrHidden.addEventListener(wake),
    scene.globe.tileLoadProgressEvent.addEventListener(wake),
    viewer.entities.collectionChanged.addEventListener(wake),
    viewer.dataSources.dataSourceAdded.addEventListener(wake),
    viewer.dataSources.dataSourceRemoved.addEventListener(wake),
  ];
  const options: AddEventListenerOptions = { capture: true, passive: true };
  for (const type of INPUT_EVENTS) window.addEventListener(type, wake, options);
  window.addEventListener("resize", wake);
  document.addEventListener("visibilitychange", wake);
  wake();

  const governor: Governor = {
    wake,
    hold: (owner, on) => {
      state = held(state, owner, on);
      // Letting go still draws the tail, so the last change is on screen.
      wake();
    },
    stop: () => {
      removers.forEach((r) => r());
      for (const type of INPUT_EVENTS) window.removeEventListener(type, wake, options);
      window.removeEventListener("resize", wake);
      document.removeEventListener("visibilitychange", wake);
      governors.delete(viewer);
      if (!viewer.isDestroyed()) scene.requestRenderMode = false;
    },
  };
  governors.set(viewer, governor);
  return governor;
}
