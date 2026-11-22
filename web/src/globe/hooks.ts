// The globe's React-side state: the widget's lifecycle, a sampled clock and the day it settles on, the camera's
// height, pitch and centre, and which layer the visitor is mostly looking at.

import { Cartesian2, Cartographic, JulianDate, Math as CesiumMath } from "@cesium/core";
import { ScreenSpaceEventHandler, ScreenSpaceEventType, type CesiumWidget } from "@cesium/engine";
import { useCallback, useEffect, useState, type RefObject } from "react";
import { isoDay } from "../layers/days";
import type { Layer } from "../lib/types";
import { cameraHeightKm, createViewer, viewFade } from "./cesium";

const CLOCK_SAMPLE_MS = 250;
/** Cursor positions are read at most this often for the value readout. */
const HOVER_SAMPLE_MS = 120;
/** How long the clock's day must hold still before daily layers follow it (a drag of the clock's scrubber passes many). */
const DAY_SETTLE_MS = 300;
const CAMERA_CHANGE_FRACTION = 0.04;

export function useViewer(container: RefObject<HTMLDivElement | null>, credits?: RefObject<HTMLDivElement | null>): CesiumWidget | null {
  const [viewer, setViewer] = useState<CesiumWidget | null>(null);
  useEffect(() => {
    if (!container.current) return;
    const v = createViewer(container.current, credits?.current ?? undefined);
    setViewer(v);
    return () => {
      setViewer(null);
      if (v.isDestroyed()) return;
      try {
        v.destroy();
      } catch (error) {
        // A throw here would end React's teardown and blank the whole site on leaving the globe. It is still reported,
        // so tests and the console see it, but the page the visitor is going to keeps working.
        window.reportError(error);
      }
    };
  }, [container, credits]);
  return viewer;
}

/** The clock's time for the panels, sampled four times a second and refreshed at once after any clock action. */
export function useClockDate(viewer: CesiumWidget | null): [Date, () => void] {
  const [now, setNow] = useState(() => new Date());
  const refresh = useCallback(() => {
    if (!viewer || viewer.isDestroyed()) return;
    const ms = JulianDate.toDate(viewer.clock.currentTime).getTime();
    setNow((prev) => (prev.getTime() === ms ? prev : new Date(ms)));
  }, [viewer]);
  useEffect(() => {
    if (!viewer) return;
    const id = window.setInterval(refresh, CLOCK_SAMPLE_MS);
    return () => window.clearInterval(id);
  }, [viewer, refresh]);
  return [now, refresh];
}

/** The clock's UTC day, changing only once it has held still for a moment: daily layers reload when it changes. */
export function useSettledDay(clockDate: Date): string {
  const candidate = isoDay(clockDate);
  const [settled, setSettled] = useState(candidate);
  useEffect(() => {
    if (candidate === settled) return;
    const id = window.setTimeout(() => setSettled(candidate), DAY_SETTLE_MS);
    return () => window.clearTimeout(id);
  }, [candidate, settled]);
  return settled;
}

/** The camera height in km, updated whenever the camera moves by a few per cent. */
export function useCameraHeight(viewer: CesiumWidget | null): number {
  const [height, setHeight] = useState(20_000);
  useEffect(() => {
    if (!viewer) return;
    viewer.camera.percentageChanged = CAMERA_CHANGE_FRACTION;
    const update = () => { if (!viewer.isDestroyed()) setHeight(cameraHeightKm(viewer)); };
    update();
    return viewer.camera.changed.addEventListener(update);
  }, [viewer]);
  return height;
}

/** The picture the visitor is mostly looking at: the topmost picture switched on and at least half faded in at this
 * height, never names, borders or an overlay (an overlay has its own key plate). When the middle of the view is in darkness, that is the night layer; otherwise
 * night-only layers are skipped. */
export function nowShowing(layers: Layer[], enabled: Record<string, boolean>, heightKm: number, night = false): Layer | null {
  const visible = (l: Layer) => enabled[l.id] && !l.live && (l.category === "base" || l.category === "night") && viewFade(l.min_view_km, heightKm) >= 0.5;
  const top = (keep: (l: Layer) => boolean) => [...layers].reverse().find((l) => visible(l) && keep(l)) ?? null;
  return (night ? top((l) => l.lighting === "night") : null) ?? top((l) => l.lighting !== "night");
}

/** The camera's pitch in degrees: −90 looking straight down, nearer 0 looking across the ground. */
export function useCameraPitch(viewer: CesiumWidget | null): number {
  const [pitch, setPitch] = useState(-90);
  useEffect(() => {
    if (!viewer) return;
    const update = () => { if (!viewer.isDestroyed()) setPitch(CesiumMath.toDegrees(viewer.camera.pitch)); };
    update();
    return viewer.camera.changed.addEventListener(update);
  }, [viewer]);
  return pitch;
}

/** The ground point under the middle of the view, or null when the view misses the Earth. */
export function useViewCentre(viewer: CesiumWidget | null): { lat: number; lon: number } | null {
  const [centre, setCentre] = useState<{ lat: number; lon: number } | null>(null);
  useEffect(() => {
    if (!viewer) return;
    const update = () => {
      if (viewer.isDestroyed()) return;
      const canvas = viewer.scene.canvas;
      const hit = viewer.camera.pickEllipsoid(new Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2));
      if (!hit) { setCentre(null); return; }
      const c = Cartographic.fromCartesian(hit);
      setCentre({ lat: CesiumMath.toDegrees(c.latitude), lon: CesiumMath.toDegrees(c.longitude) });
    };
    update();
    return viewer.camera.changed.addEventListener(update);
  }, [viewer]);
  return centre;
}

/** The ground point under a mouse cursor, sampled a few times a second, while ``active``; null for touch screens,
 * which have no hover (they read the value in the point card instead). */
export function useHoverPoint(viewer: CesiumWidget | null, active: boolean): { lat: number; lon: number } | null {
  const [point, setPoint] = useState<{ lat: number; lon: number } | null>(null);
  useEffect(() => {
    if (!viewer || !active || !window.matchMedia("(pointer: fine)").matches) { setPoint(null); return; }
    const handler = new ScreenSpaceEventHandler(viewer.scene.canvas);
    let last = 0, timer = 0, latest: Cartesian2 | null = null;
    const read = () => {
      timer = 0;
      if (!latest || viewer.isDestroyed()) return;
      last = performance.now();
      const hit = viewer.camera.pickEllipsoid(latest);
      if (!hit) { setPoint(null); return; }
      const c = Cartographic.fromCartesian(hit);
      setPoint({ lat: CesiumMath.toDegrees(c.latitude), lon: CesiumMath.toDegrees(c.longitude) });
    };
    // At most one read per interval, and always one for where the cursor came to rest.
    handler.setInputAction((move: { endPosition: Cartesian2 }) => {
      latest = Cartesian2.clone(move.endPosition, latest ?? undefined);
      if (timer) return;
      timer = window.setTimeout(read, Math.max(0, HOVER_SAMPLE_MS - (performance.now() - last)));
    }, ScreenSpaceEventType.MOUSE_MOVE);
    // The cursor leaving the globe, or the globe moving under a still cursor, ends the reading: it would name a
    // point no longer under the cursor.
    const clear = () => { window.clearTimeout(timer); timer = 0; latest = null; setPoint(null); };
    const canvas = viewer.scene.canvas;
    canvas.addEventListener("mouseleave", clear);
    const stopMove = viewer.camera.moveStart.addEventListener(clear);
    return () => { clear(); canvas.removeEventListener("mouseleave", clear); stopMove(); handler.destroy(); };
  }, [viewer, active]);
  return point;
}
