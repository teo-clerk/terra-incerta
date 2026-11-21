import { Cartesian3, JulianDate } from "@cesium/core";
import { SceneTransforms, type CesiumWidget } from "@cesium/engine";
import { useEffect, useRef } from "react";
import type { EventLayer } from "../events/entities";
import type { SatelliteLayer } from "../satellites/entities";
import type { TileStats } from "../sentinel2/tiles";
import { cameraHeightKm, trackFrameTimes, type FrameStats } from "./cesium";
import type { ScreenPoint } from "./picking";

declare global {
  interface Window {
    /** Read by the end-to-end tests and the frame-time report. It reads state and moves the clock; it sends
     * nothing anywhere and holds nothing private, so it ships in the built page the tests run against. */
    __eoatlas?: {
      frameStats: () => FrameStats;
      jumpDays: (d: number) => void;
      /** The clock's UTC day (it runs ahead of the wall clock at speed, so near midnight the two differ). */
      clockDay: () => string;
      cameraHeightKm: () => number;
      satellitePoints: () => ScreenPoint[];
      eventPoints: () => ScreenPoint[];
      /** Where a point on Earth is drawn, in page pixels; null when it falls outside the canvas. Not tested for being
       * hidden behind the Earth: use it for points on the near side. */
      pageXYOf: (lon: number, lat: number, heightM: number) => { x: number; y: number } | null;
      /** The live Sentinel-2 picture: bytes and requests the broker counted, and the tiles' measured timings. */
      sceneStats: () => { bytes: number; requests: number; budget: number; tiles: TileStats | null; state: string };
      /** The colour drawn at a point on Earth, read from a frame rendered for the purpose; null off the canvas. */
      pixelAt: (lon: number, lat: number) => [number, number, number] | null;
      /** The colours of ``n`` drawing-buffer pixels running east (rightwards) from a point; null off the canvas. */
      pixelRow: (lon: number, lat: number, n: number) => [number, number, number][] | null;
    };
  }
}

/** What the hook reads of the live picture on screen: a point's scene or a fire's pair. */
type LivePicture = { progress: { bytes: number; requests: number; budget: number }; state: { kind: string }; stats: () => TileStats | null };

export function useTestHook(viewer: CesiumWidget | null, satellites: SatelliteLayer | null, events: EventLayer | null, refreshClock: () => void,
  scene: LivePicture): void {
  const satellitesRef = useRef(satellites);
  const eventsRef = useRef(events);
  const sceneRef = useRef(scene);
  useEffect(() => { satellitesRef.current = satellites; eventsRef.current = events; sceneRef.current = scene; }, [satellites, events, scene]);
  useEffect(() => {
    // Only for the development server and automated browsers (Playwright sets navigator.webdriver): a visitor's page
    // carries no handle that reads its canvas back or moves its clock.
    if (!viewer || !(import.meta.env.DEV || navigator.webdriver)) return;
    const frames = trackFrameTimes(viewer);
    window.__eoatlas = {
      frameStats: frames.stats,
      jumpDays: (d) => { viewer.clock.currentTime = JulianDate.addDays(viewer.clock.currentTime, d, new JulianDate()); refreshClock(); },
      cameraHeightKm: () => cameraHeightKm(viewer),
      clockDay: () => JulianDate.toDate(viewer.clock.currentTime).toISOString().slice(0, 10),
      satellitePoints: () => satellitesRef.current?.screenPoints() ?? [],
      eventPoints: () => eventsRef.current?.screenPoints() ?? [],
      pageXYOf: (lon, lat, heightM) => {
        const at = SceneTransforms.worldToWindowCoordinates(viewer.scene, Cartesian3.fromDegrees(lon, lat, heightM));
        const box = viewer.canvas.getBoundingClientRect();
        if (!at || at.x < 0 || at.y < 0 || at.x > box.width || at.y > box.height) return null;
        return { x: box.left + at.x, y: box.top + at.y };
      },
      sceneStats: () => {
        const { progress, state, stats } = sceneRef.current;
        return { bytes: progress.bytes, requests: progress.requests, budget: progress.budget, tiles: stats(), state: state.kind };
      },
      pixelAt: (lon, lat) => window.__eoatlas?.pixelRow(lon, lat, 1)?.[0] ?? null,
      pixelRow: (lon, lat, n) => {
        const at = SceneTransforms.worldToWindowCoordinates(viewer.scene, Cartesian3.fromDegrees(lon, lat, 0));
        if (!at) return null;
        // The drawing buffer is only readable in the task that rendered it, so render and copy it here.
        viewer.render();
        const ratio = viewer.canvas.width / viewer.canvas.clientWidth;
        const x = Math.round(at.x * ratio), y = Math.round(at.y * ratio);
        if (x < 0 || y < 0 || x + n > viewer.canvas.width || y >= viewer.canvas.height) return null;
        const copy = document.createElement("canvas");
        copy.width = n; copy.height = 1;
        const ctx = copy.getContext("2d");
        if (!ctx) return null;
        ctx.drawImage(viewer.canvas, x, y, n, 1, 0, 0, n, 1);
        const data = ctx.getImageData(0, 0, n, 1).data;
        return Array.from({ length: n }, (_, i) => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]] as [number, number, number]);
      },
    };
    return () => { frames.stop(); delete window.__eoatlas; };
  }, [viewer, refreshClock]);
}
