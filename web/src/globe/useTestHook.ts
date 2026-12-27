import { Cartesian3, JulianDate, Matrix3 } from "@cesium/core";
import type { AircraftDrawn } from "../aircraft/layer";
import type { CamerasDrawn } from "../cameras/layer";
import type { FloodsDrawn } from "../floods/floodLayer";
import type { GnssDrawn } from "../gnss/layer";
import type { ShipsDrawn } from "../ships/layer";
import { PerspectiveFrustum, SceneTransforms, Transforms, type CesiumWidget } from "@cesium/engine";
import { precessFromJ2000 } from "../sky/precession";
import { raDecToUnitVector } from "../sky/stars";
import { useEffect, useRef, type MutableRefObject } from "react";
import type { CatalogueLayer, CatalogueStats } from "../catalogue/layer";
import type { EventLayer } from "../events/entities";
import type { SatelliteLayer } from "../satellites/entities";
import type { TileStats } from "../sentinel2/tiles";
import type { StoryHandle, StoryReport } from "../stories/handle";
import type { PlaybackAction } from "../stories/playback";
import { EARTH_RADIUS_M } from "./framing";
import type { MapLayer } from "./mapLayer";
import { governorOf } from "./renderGovernor";
import { cameraHeightKm, trackFrameTimes, type FrameStats } from "./cesium";
import type { Nearable, ScreenPoint } from "./picking";

declare global {
  interface Window {
    /** Read by the end-to-end tests and the frame-time report. It reads state, moves the clock and drives a story's
     * playback (never its 10 m question); it sends nothing anywhere and holds nothing private. Its code is in the built
     * page, but it is set up only on the development server or in an automated browser (navigator.webdriver, below). */
    __eoatlas?: {
      frameStats: () => FrameStats;
      /** Whether the globe's tiles for this view have all loaded (Cesium's own count), whatever the hour's lighting. */
      tilesLoaded: () => boolean;
      /** The entity the camera rides (Cesium's tracked entity), or null. */
      trackedId: () => string | null;
      /** The ships drawn now (ships/layer.ts), or null while they are off. */
      shipsDrawn: () => ShipsDrawn | null;
      gnssDrawn: () => GnssDrawn | null;
      aircraftDrawn: () => AircraftDrawn | null;
      camerasDrawn: () => CamerasDrawn | null;
      /** What the flood extents' layer draws now (floods/floodLayer.ts), or null while it is off. */
      floodsDrawn: () => FloodsDrawn | null;
      /** What the cyclone layer draws now (cyclones/cycloneLayer.ts), or null before it is added. */
      cyclonesDrawn: () => { marks: number; tracks: number; forecasts: number; cones: number } | null;
      jumpDays: (d: number) => void;
      /** The clock's UTC day (it runs ahead of the wall clock at speed, so near midnight the two differ). */
      clockDay: () => string;
      clockMs: () => number;
      cameraHeightKm: () => number;
      /** A curated satellite's uncertainty band at the clock's time: whether it is drawn, and its length along the path. */
      band: (norad: number) => { shown: boolean; lengthKm: number } | null;
      /** The entity the camera follows, if any, and how far the camera is from where it is drawn (m). */
      tracked: () => { id: string | null; distanceM: number | null };
      /** Where a place on the ground is on the canvas (px), or null when it is off the view. */
      screenOf: (lon: number, lat: number) => { x: number; y: number } | null;
      /** Puts the camera above a place, looking straight down from ``heightKm``. */
      lookFrom: (lon: number, lat: number, heightKm: number) => void;
      satellitePoints: () => ScreenPoint[];
      eventPoints: () => ScreenPoint[];
      /** The satellites', events', catalogue objects' and families' marks within ``radius`` canvas pixels of (x, y), so
       * the layer pictures (scripts/layer-thumbs.mjs) can be cut where none is drawn. Ships, aircraft and cameras have
       * their own readers above. */
      marksNear: (x: number, y: number, radius: number) => ScreenPoint[];
      /** Each drawn catalogue file's counts (catalogue/layer.ts), and its drawn objects on the near side, projected. */
      catalogue: () => { stats: Partial<Record<string, CatalogueStats>>; points: ScreenPoint[] };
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
      /** Whether the star sky is drawn behind the globe. */
      skyDrawn: () => boolean;
      /** Points the camera from beyond the Earth at a J2000 right ascension and declination (moved to the clock's date
       * when ``precess``), with the given field of view, so that point of the sky sits at the canvas's centre. */
      aimAtSky: (raDeg: number, decDeg: number, fovDeg: number, precess: boolean) => void;
      /** ``n`` drawing-buffer pixels across the canvas's centre row, centred, from a frame rendered for the purpose. */
      centreRow: (n: number) => [number, number, number][] | null;
      /** The registry rows drawn now, by id, sorted. */
      drawnRows: () => string[];
      /** The story being told (stories/handle.ts), or null; and a step of its playback, as its buttons would. */
      story: () => StoryReport | null;
      storyAct: (action: PlaybackAction) => void;
    };
  }
}

/** What the hook reads of the live picture on screen: a point's scene or a fire's pair. */
type LivePicture = { progress: { bytes: number; requests: number; budget: number }; state: { kind: string }; stats: () => TileStats | null };

/** The globe's layers the hook reads, whether the place sign is drawn, and the registry rows drawn (the visitor's
 * switches with a story's or a measured look's drawn over them: layers/choice.ts). */
type Layers = {
  satellites: SatelliteLayer | null; events: EventLayer | null; objects: readonly CatalogueLayer[]; names: MapLayer | null; sign: boolean;
  drawn: Readonly<Record<string, boolean>>;
  /** The families' layers (fires, cyclones and the rest), for what the cyclone layer draws. */
  families: readonly Nearable[];
  floods: () => FloodsDrawn | null;
  ships: () => ShipsDrawn | null;
  gnss: () => GnssDrawn | null;
  aircraft: () => AircraftDrawn | null;
  cameras: () => CamerasDrawn | null;
};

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

export function useTestHook(viewer: CesiumWidget | null, layers: Layers, refreshClock: () => void, scene: LivePicture,
  story: MutableRefObject<StoryHandle | null>): void {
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
      tilesLoaded: () => viewer.scene.globe.tilesLoaded,
      trackedId: () => viewer.trackedEntity?.id ?? null,
      floodsDrawn: () => layersRef.current.floods(),
      shipsDrawn: () => layersRef.current.ships(),
      gnssDrawn: () => layersRef.current.gnss(),
      aircraftDrawn: () => layersRef.current.aircraft(),
      camerasDrawn: () => layersRef.current.cameras(),
      cyclonesDrawn: () => {
        type Counted = { drawn: () => { marks: number; tracks: number; forecasts: number; cones: number } };
        const layer = layersRef.current.families.find((l): l is Nearable & Counted => typeof (l as Partial<Counted>).drawn === "function");
        return layer ? layer.drawn() : null;
      },
      jumpDays: (d) => { viewer.clock.currentTime = JulianDate.addDays(viewer.clock.currentTime, d, new JulianDate()); refreshClock(); },
      cameraHeightKm: () => cameraHeightKm(viewer),
      band: (norad) => {
        const line = viewer.entities.getById(`band-${norad}`)?.polyline;
        if (!line) return null;
        const now = viewer.clock.currentTime;
        const points = (line.positions?.getValue(now) ?? []) as Cartesian3[];
        const lengthKm = points.slice(1).reduce((sum, p, k) => sum + Cartesian3.distance(p, points[k]), 0) / 1000;
        return { shown: Boolean(line.show?.getValue(now)) && points.length > 1, lengthKm };
      },
      tracked: () => {
        const entity = viewer.trackedEntity;
        const at = entity?.position?.getValue(viewer.clock.currentTime);
        return { id: entity?.id ?? null, distanceM: at ? Cartesian3.distance(viewer.camera.positionWC, at) : null };
      },
      screenOf: (lon, lat) => {
        const at = SceneTransforms.worldToWindowCoordinates(viewer.scene, Cartesian3.fromDegrees(lon, lat));
        return at ? { x: at.x, y: at.y } : null;
      },
      lookFrom: (lon, lat, heightKm) => {
        viewer.camera.setView({ destination: Cartesian3.fromDegrees(lon, lat, heightKm * 1000) });
        viewer.scene.requestRender();
      },
      clockDay: () => JulianDate.toDate(viewer.clock.currentTime).toISOString().slice(0, 10),
      clockMs: () => JulianDate.toDate(viewer.clock.currentTime).getTime(),
      satellitePoints: () => layersRef.current.satellites?.screenPoints() ?? [],
      eventPoints: () => layersRef.current.events?.screenPoints() ?? [],
      marksNear: (x, y, radius) => {
        const { satellites, events, objects, families } = layersRef.current;
        const drawn = [...(satellites?.screenPoints() ?? []), ...(events?.screenPoints() ?? [])]
          .filter((p) => Math.hypot(p.x - x, p.y - y) <= radius);
        const near = [...objects, ...families].flatMap((l) => l.near(x, y, radius)).map(({ id, kind, label, x: px, y: py }) => ({ id, kind, label, x: px, y: py }));
        return [...drawn, ...near];
      },
      catalogue: () => {
        const objects = layersRef.current.objects;
        return { stats: Object.fromEntries(objects.map((l) => [l.feed, l.stats()])), points: objects.flatMap((l) => l.screenPoints()) };
      },
      // Both read what the frames after a change have laid out, so they ask for those frames (renderGovernor.ts).
      missingLetters: () => { governorOf(viewer)?.wake(); return missingLetters(viewer); },
      shown: () => {
        governorOf(viewer)?.wake();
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
      skyDrawn: () => Boolean(viewer.scene.skyBox?.show),
      aimAtSky: (raDeg, decDeg, fovDeg, precess) => {
        const time = viewer.clock.currentTime;
        const j2000 = raDecToUnitVector(raDeg, decDeg);
        const teme = precess ? precessFromJ2000(j2000, JulianDate.toDate(time).getTime()) : j2000;
        const toFixed = Transforms.computeTemeToPseudoFixedMatrix(time, new Matrix3());
        const direction = Cartesian3.normalize(Matrix3.multiplyByVector(toFixed, new Cartesian3(...teme), new Cartesian3()), new Cartesian3());
        const side = Cartesian3.normalize(Cartesian3.cross(direction, Cartesian3.UNIT_Z, new Cartesian3()), new Cartesian3());
        const up = Cartesian3.cross(side, direction, new Cartesian3());
        viewer.camera.setView({ destination: Cartesian3.multiplyByScalar(direction, 4e7, new Cartesian3()), orientation: { direction, up } });
        if (viewer.camera.frustum instanceof PerspectiveFrustum) viewer.camera.frustum.fov = (fovDeg * Math.PI) / 180;
      },
      centreRow: (n) => {
        viewer.scene.requestRender();
        viewer.render();
        const { width, height } = viewer.canvas;
        const x = Math.round(width / 2 - n / 2), y = Math.round(height / 2);
        if (x < 0 || x + n > width) return null;
        const copy = document.createElement("canvas");
        copy.width = n; copy.height = 1;
        const ctx = copy.getContext("2d");
        if (!ctx) return null;
        ctx.drawImage(viewer.canvas, x, y, n, 1, 0, 0, n, 1);
        const data = ctx.getImageData(0, 0, n, 1).data;
        return Array.from({ length: n }, (_, i) => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]] as [number, number, number]);
      },
      drawnRows: () => Object.entries(layersRef.current.drawn).filter(([, on]) => on).map(([id]) => id).sort(),
      story: () => story.current?.report() ?? null,
      storyAct: (action) => story.current?.act(action),
      lookStages: () => {
        const stages = viewer.scene.postProcessStages;
        return Array.from({ length: stages.length }, (_, i) => stages.get(i))
          .filter((s) => s.enabled && s.name.startsWith("look_")).map((s) => s.name);
      },
      pixelRow: (lon, lat, n) => {
        const at = SceneTransforms.worldToWindowCoordinates(viewer.scene, Cartesian3.fromDegrees(lon, lat, 0));
        if (!at) return null;
        // The drawing buffer is only readable in the task that rendered it, so render (asking for the frame: the globe
        // draws on demand) and copy it here.
        viewer.scene.requestRender();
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
  }, [viewer, refreshClock, story]);
}
