// The globe's React-side state: the widget's lifecycle, a sampled clock and the day it settles on, the camera's
// height, pitch and centre, and which layer the visitor is mostly looking at.

import { Cartesian2, Cartesian3, Cartographic, JulianDate, Math as CesiumMath } from "@cesium/core";
import { PerspectiveFrustum, ScreenSpaceEventHandler, ScreenSpaceEventType, type CesiumWidget } from "@cesium/engine";
import { useCallback, useEffect, useState, type RefObject } from "react";
import { listed } from "../layers/choice";
import { isoDay } from "../layers/days";
import type { Layer } from "../lib/types";
import { cameraHeightKm, createViewer, homeHeightM, viewFade } from "./cesium";
import { DETAIL_LAYER } from "./detail";
import { landingBand } from "./flight";
import { pacePhone } from "./phonePace";
import { governRendering } from "./renderGovernor";
import { landingPitch } from "./framing";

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
    // It draws only when something changes (renderGovernor.ts).
    const governor = governRendering(v);
    const stopPace = pacePhone(v);
    setViewer(v);
    return () => {
      setViewer(null);
      stopPace();
      governor.stop();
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

/** The landing view's height for this window, in km, kept as the window changes (globe/reveal.ts measures against it).
 * Until the camera is moved by anyone (a drag, a flight, a link landing), it follows: a window made taller or turned
 * to portrait keeps the whole Earth in the landing view, centred in the band the chrome leaves (tilted north a little,
 * which moves the picture down without changing the height). */
export function useHomeFraming(viewer: CesiumWidget | null): number | null {
  const [homeKm, setHomeKm] = useState<number | null>(null);
  useEffect(() => {
    if (!viewer) return;
    // createViewer put the camera at home; while it is still exactly there, the visitor has not moved it.
    let placed = Cartesian3.clone(viewer.camera.positionWC);
    const fit = () => {
      if (viewer.isDestroyed()) return;
      const { clientWidth: w, clientHeight: h } = viewer.canvas;
      const frustum = viewer.camera.frustum;
      const perspective = frustum instanceof PerspectiveFrustum ? frustum : null;
      const heightM = homeHeightM(w, h, perspective?.fov);
      setHomeKm(heightM / 1000);
      if (!Cartesian3.equalsEpsilon(viewer.camera.positionWC, placed, 0, 1)) return;
      const at = Cartographic.fromCartesian(viewer.camera.positionWC);
      const band = landingBand(viewer);
      const pitch = landingPitch(band.height, band.top, band.bottom, perspective?.fovy ?? CesiumMath.PI_OVER_THREE);
      viewer.camera.setView({ destination: Cartesian3.fromRadians(at.longitude, at.latitude, heightM), orientation: { heading: 0, pitch, roll: 0 } });
      placed = Cartesian3.clone(viewer.camera.positionWC);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(viewer.canvas);
    return () => observer.disconnect();
  }, [viewer]);
  return homeKm;
}

/** The picture the visitor is mostly looking at: the topmost picture switched on and at least half faded in at this
 * height, never names, borders or an overlay (an overlay has its own key plate). When the middle of the view is in darkness, that is the night layer; otherwise
 * night-only layers are skipped. ``closeUp``: the close-up detail covers the mosaic (globe/detail.ts). */
export function nowShowing(layers: Layer[], enabled: Record<string, boolean>, heightKm: number, night = false, closeUp = false): Layer | null {
  if (closeUp) return layers.find((l) => l.id === DETAIL_LAYER) ?? null;
  const visible = (l: Layer) => enabled[l.id] && !l.live && (l.category === "base" || l.category === "night") && viewFade(l.min_view_km, heightKm) >= 0.5;
  const top = (keep: (l: Layer) => boolean) => listed(layers).reverse().find((l) => visible(l) && keep(l)) ?? null;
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
