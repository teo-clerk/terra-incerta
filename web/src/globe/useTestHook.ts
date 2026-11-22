import { Cartesian3, JulianDate } from "@cesium/core";
import { PerspectiveFrustum, SceneTransforms, type CesiumWidget } from "@cesium/engine";
import { useEffect, useRef } from "react";
import type { EventLayer } from "../events/entities";
import type { SatelliteLayer } from "../satellites/entities";
import type { TileStats } from "../sentinel2/tiles";
import { EARTH_RADIUS_M } from "./framing";
import type { MapLayer } from "./mapLayer";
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
      /** Shown satellite names with letters still drawn as gaps, and those letters. Cesium adds a letter to its atlas the
       * frame after a name first needs it, so a new name can lack letters for a frame or two (seconds in a software
       * renderer); a letter still missing after that is lost. */
      missingLetters: () => { text: string; missing: string }[];
      /** What the globe draws now (globe/reveal.ts): counts of names and marks on screen, whether the strips and the
       * place sign are drawn, what has loaded, and how much of the canvas's height the Earth's disc spans. */
      shown: () => {
        satellites: number; satelliteNames: number; paint: boolean; eventsDrawn: number; events: number;
        namesReady: boolean; placeNames: number; placeSign: boolean; earthShareOfHeight: number;
      };
      /** Where a point on Earth is drawn, in page pixels; null when it falls outside the canvas. Not tested for being
       * hidden behind the Earth: use it for points on the near side. */
      pageXYOf: (lon: number, lat: number, heightM: number) => { x: number; y: number } | null;
      /** The live Sentinel-2 picture: bytes and requests the broker counted, and the tiles' measured timings. */
      sceneStats: () => { bytes: number; requests: number; budget: number; tiles: TileStats | null; state: string };
      /** The colour drawn at a point on Earth, read from a frame rendered for the purpose; null off the canvas. */
      pixelAt: (lon: number, lat: number) => [number, number, number] | null;
      /** The colours of ``n`` drawing-buffer pixels running east (rightwards) from a point; null off the canvas. */
      pixelRow: (lon: number, lat: number, n: number) => [number, number, number][] | null;
      /** The names of the sensor looks' post-process stages that are switched on (looks/useLooks.ts). */
      lookStages: () => string[];
    };
  }
}

/** What the hook reads of the live picture on screen: a point's scene or a fire's pair. */
type LivePicture = { progress: { bytes: number; requests: number; budget: number }; state: { kind: string }; stats: () => TileStats | null };

/** The globe's layers the hook reads, and whether the place sign is drawn. */
type Layers = { satellites: SatelliteLayer | null; events: EventLayer | null; names: MapLayer | null; sign: boolean };

/** How much of the canvas's height the Earth's disc spans: its apparent diameter over the vertical field of view. */
function earthShare(viewer: CesiumWidget): number {
  const frustum = viewer.camera.frustum;
  const fovy = (frustum instanceof PerspectiveFrustum ? frustum.fovy : undefined) ?? Math.PI / 3;
  const distance = Cartesian3.magnitude(viewer.camera.positionWC);
  if (!(distance > EARTH_RADIUS_M)) return Number.POSITIVE_INFINITY;
  return Math.tan(Math.asin(EARTH_RADIUS_M / distance)) / Math.tan(fovy / 2);
}

/** The private shape of Cesium's entity labels read here: each label's glyphs and the billboard drawing each. */
type GlyphLabel = { show: boolean; text: string; _glyphs: { billboard?: { ready: boolean } }[] };

function missingLetters(viewer: CesiumWidget): { text: string; missing: string }[] {
  const clustering = viewer.dataSourceDisplay.defaultDataSource.clustering as unknown as { _labelCollection?: { length: number; get: (i: number) => GlyphLabel } };
  const labels = clustering._labelCollection;
  if (!labels) return [];
  const out: { text: string; missing: string }[] = [];
  for (let i = 0; i < labels.length; i++) {
    const label = labels.get(i);
    if (!label.show) continue;
    const chars = Array.from(label.text);
    const missing = chars.filter((c, k) => c.trim() !== "" && !label._glyphs[k]?.billboard?.ready).join("");
    if (missing) out.push({ text: label.text, missing });
  }
  return out;
}

export function useTestHook(viewer: CesiumWidget | null, layers: Layers, refreshClock: () => void, scene: LivePicture): void {
  const layersRef = useRef(layers);
  const sceneRef = useRef(scene);
  useEffect(() => { layersRef.current = layers; sceneRef.current = scene; }, [layers, scene]);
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
      satellitePoints: () => layersRef.current.satellites?.screenPoints() ?? [],
      eventPoints: () => layersRef.current.events?.screenPoints() ?? [],
      missingLetters: () => missingLetters(viewer),
      shown: () => {
        const { satellites, events, names, sign } = layersRef.current;
        return {
          satellites: satellites?.screenPoints().length ?? 0,
          satelliteNames: satellites?.shownNames() ?? 0,
          paint: satellites?.painting() ?? false,
          eventsDrawn: events?.drawnCount() ?? 0,
          events: events?.screenPoints().length ?? 0,
          namesReady: names !== null,
          placeNames: names?.nameCount() ?? 0,
          placeSign: sign,
          earthShareOfHeight: earthShare(viewer),
        };
      },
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
      lookStages: () => {
        const stages = viewer.scene.postProcessStages;
        return Array.from({ length: stages.length }, (_, i) => stages.get(i))
          .filter((s) => s.enabled && s.name.startsWith("look_")).map((s) => s.name);
      },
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
