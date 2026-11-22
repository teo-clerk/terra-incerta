// The globe's clock moves and holds (moved out of GlobeView.tsx in fusion phase 6, stage 0, so a story's player can
// be wired in beside them): set the clock within its window, step it a day, and hold it at a moment with what shows
// that moment switched on, as "See from orbit" and a picture's "Fly in" do.

import { JulianDate } from "@cesium/core";
import { PerspectiveFrustum, type CesiumWidget } from "@cesium/engine";
import { useCallback, useRef } from "react";
import { orbitPlan } from "../events/describe";
import { latestReport } from "../events/track";
import type { EarthEvent } from "../events/types";
import type { Layer } from "../lib/types";
import type { Found } from "../sentinel2/find";
import { metresPerDegreeLon } from "../sentinel2/grid";
import type { Landing } from "./flight";
import { heightToFit } from "./framing";
import type { ImageryState } from "./useImagery";

const DAY_MS = 86_400_000;

type Deps = {
  viewer: CesiumWidget | null;
  refreshClock: () => void;
  clockWindow: { start: Date; stop: Date } | null;
  setDrawer: (drawer: null) => void;
  setPlaying: (playing: boolean) => void;
  layers: readonly Layer[] | null;
  layerIds: ReadonlySet<string>;
  imagery: ImageryState;
  fly: (lon: number, lat: number, height: number, landing?: Landing) => void;
};

export function useHolds({ viewer, refreshClock, clockWindow, setDrawer, setPlaying, layers, layerIds, imagery, fly }: Deps) {
  const setClock = useCallback((d: Date) => {
    if (!viewer) return;
    viewer.clock.currentTime = JulianDate.fromDate(d);
    refreshClock();
  }, [viewer, refreshClock]);
  /** A time kept inside the clock's window. */
  const inWindow = useCallback((ms: number) => {
    const lo = clockWindow?.start.getTime() ?? Number.NEGATIVE_INFINITY, hi = clockWindow?.stop.getTime() ?? Number.POSITIVE_INFINITY;
    return new Date(Math.min(hi, Math.max(lo, ms)));
  }, [clockWindow]);
  /** A whole day on the clock; the daily layers follow. */
  const stepDay = useCallback((days: 1 | -1) => {
    if (!viewer) return;
    setClock(inWindow(JulianDate.toDate(viewer.clock.currentTime).getTime() + days * DAY_MS));
  }, [viewer, inWindow, setClock]);

  /** Overlays the last hold switched on, so the next hold can switch them off again rather than pile them up.
   * Base layers are left alone: they swap within their group, and switching one off would leave none. */
  const heldOverlays = useRef<readonly string[]>([]);
  /** Set the clock to a moment and hold it there, so the pictures of that day stay on screen; switch on what shows
   * it. An open drawer would hide the key of what was switched on, so it closes (handing focus to the card if the
   * drawer had it). */
  const holdAt = (ms: number, layerList: readonly string[]) => {
    const drawerHadFocus = document.getElementById("drawer")?.contains(document.activeElement) ?? false;
    setDrawer(null);
    setClock(inWindow(ms));
    setPlaying(false);
    if (viewer) viewer.clock.shouldAnimate = false;
    const wanted = layerList.filter((id) => layerIds.has(id));
    heldOverlays.current.filter((id) => !wanted.includes(id)).forEach((id) => imagery.toggle(id, false));
    // The visitor's own switches, not the drawn ones: an overlay of theirs hidden under the measured look stays theirs.
    heldOverlays.current = wanted.filter((id) => !imagery.chosen[id] && layers?.find((l) => l.id === id)?.category === "overlay");
    wanted.forEach((id) => imagery.toggle(id, true));
    if (drawerHadFocus) requestAnimationFrame(() => document.querySelector<HTMLElement>(".card .card-title")?.focus({ preventScroll: true }));
  };
  /** Fly to an event, set the clock to its day and switch on what shows it. */
  const seeFromOrbit = (e: EarthEvent) => {
    const plan = orbitPlan(e, layerIds, Date.now());
    const r = latestReport(e);
    // holdAt closes the drawer just after, before the page is drawn again: the flight frames the place without it.
    fly(r.lon, r.lat, plan.heightM, { drawerClosing: true });
    holdAt(plan.at, plan.layers);
  };
  /** Look straight down on a picture, with the clock at the moment it was taken (when the clock can go back that far),
   * so the satellites and the daily layers show that moment too. */
  const seeScene = (found: Found) => {
    const r = found.region;
    const widthM = (r.east - r.west) * metresPerDegreeLon((r.north + r.south) / 2);
    const frustum = viewer?.camera.frustum;
    const fov = frustum instanceof PerspectiveFrustum && frustum.fov !== undefined ? frustum.fov : Math.PI / 3;
    const aspect = viewer ? viewer.canvas.clientWidth / Math.max(1, viewer.canvas.clientHeight) : 1;
    const taken = found.scene.taken.getTime();
    const holds = !clockWindow || taken >= clockWindow.start.getTime();
    fly((r.west + r.east) / 2, (r.south + r.north) / 2, heightToFit(widthM, fov, aspect), { drawerClosing: holds });
    if (holds) holdAt(taken, []);
  };
  return { setClock, inWindow, stepDay, holdAt, seeFromOrbit, seeScene };
}
