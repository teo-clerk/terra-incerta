// Everything this page asks of CesiumJS: a viewer with no Cesium ion service, lit by the real sun, imagery from
// the registry, and the frame-time ledger the launch checklist measures (doc 09 §5: median ≤ 16.7 ms, p95 ≤ 33.3 ms).

import { BoundingSphere, Cartesian2, Cartesian3, Color, HeadingPitchRange, Math as CesiumMath, Rectangle } from "@cesium/core";
import {
  buildModuleUrl,
  CameraEventType,
  CesiumWidget,
  Credit,
  CreditDisplay,
  DiscardMissingTileImagePolicy,
  ImageryLayer,
  type ImageryProvider,
  Ion,
  KeyboardEventModifier,
  Resource,
  type TileDiscardPolicy,
  TileMapServiceImageryProvider,
  UrlTemplateImageryProvider,
} from "@cesium/engine";
import "@cesium/engine/Source/Widget/CesiumWidget.css";
import { mayAsk, withYear } from "../layers/ask";
import { tileUrlFor } from "../layers/days";
import { lightingFadeFor, NIGHT_LIGHTS_MIN_VIEW_KM, resolutionScaleFor, viewFade } from "./closeIn";
import { skipTurnsAboutNoAxis } from "./cameraGuard";
import { DETAIL_LAYER } from "./detail";
import { homeHeight } from "./framing";
import { isPhone, PHONE_MSAA, pixelRatioCap } from "./phonePace";
import { createTerrain, type Terrain } from "./terrain";
import { framingLon } from "../satellites/sun";
import type { Layer } from "../lib/types";

/** ESA's Earth-observation centre at Frascati: where the page opens, with the whole Earth in view. */
export const HOME = { lat: 41.83, lon: 12.67, name: "ESA ESRIN, Frascati" } as const;
/** Used only while the window has no size yet; framing.ts's homeHeight fits the Earth to the window. */
const HOME_HEIGHT_M = 2.45e7;
/** Cesium's default field of view, across the longer side. */
const DEFAULT_FOV = Math.PI / 3;

/** How far the opening view may turn toward the day-night line: less on a narrow window, where a long turn
 * pushes ESRIN's sign off the edge. */
const FRAMING_SHIFT_DEG = 45;
const FRAMING_SHIFT_PORTRAIT_DEG = 18;

/** The landing view's camera height (m) for a window this size: the Earth fills about 80 % of a landscape window's
 * height, 115 % of a portrait one's width (framing.ts). */
export const homeHeightM = (width: number, height: number, fov = DEFAULT_FOV): number => homeHeight(width, height, fov) ?? HOME_HEIGHT_M;

/** The opening view: the whole Earth, centred near ESRIN but turned toward the nearer day-night line. */
export const homeView = (at: Date, width: number, height: number, fov = DEFAULT_FOV): Cartesian3 => {
  const portrait = height > width;
  return Cartesian3.fromDegrees(framingLon(HOME.lon, at, portrait ? FRAMING_SHIFT_PORTRAIT_DEG : FRAMING_SHIFT_DEG),
    HOME.lat - (portrait ? 6 : 10), homeHeightM(width, height, fov));
};

/** The real sun's shading (and the ground atmosphere, which fades with it) lifts as the camera comes down past the
 * height where the city lights step aside (closeIn.ts): the night places, the Nile at night among them, are seen
 * from above it, dark with their lights; closer in, a place at night shows the 10 m mosaic rather than 500 m blurs of
 * light over a black ground. Cesium measures these distances from Earth's centre. */
const LIGHTING_FADE = lightingFadeFor(NIGHT_LIGHTS_MIN_VIEW_KM);
/** Far away, Cesium's ground atmosphere paints the night side over with dark sky colour, which would hide the
 * city lights; these distances (also from Earth's centre, 30,000 and 60,000 km) keep the night surface visible from
 * orbit. */
const NIGHT_FADE_OUT_M = 3.0e7;
const NIGHT_FADE_IN_M = 6.0e7;
/** The globe shades its night side to 30 %; city lights are brightened to read as lights through it. */
const NIGHT_LIGHTS_BRIGHTNESS = 2.6;
const MIN_ZOOM_M = 150;
const MAX_ZOOM_M = 4.5e7;

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

const TERRAIN = new WeakMap<CesiumWidget, Terrain>();

/** The relief behind a viewer: its elevation reader and tile counts. */
export const terrainOf = (viewer: CesiumWidget): Terrain | undefined => TERRAIN.get(viewer);

/** The camera's angle when tilted: relief only reads obliquely (these heightmaps carry no shading normals). */
export const TILT_PITCH_DEG = -45;
const TOP_DOWN_PITCH_DEG = -90;

/** The ground point in the middle of the view: terrain if loaded, else the ellipsoid. */
export function viewCentre(viewer: CesiumWidget): Cartesian3 | undefined {
  const { scene, camera } = viewer;
  const middle = new Cartesian2(scene.canvas.clientWidth / 2, scene.canvas.clientHeight / 2);
  const ray = camera.getPickRay(middle);
  return (ray && scene.globe.pick(ray, scene)) ?? camera.pickEllipsoid(middle) ?? undefined;
}

/** Tilt the view to look across the ground, or back to straight down, turning about the middle of the view. */
export function tiltView(viewer: CesiumWidget, tilted: boolean, durationS: number): void {
  const centre = viewCentre(viewer);
  if (!centre) return;
  const camera = viewer.camera;
  const range = Cartesian3.distance(camera.positionWC, centre);
  const pitch = CesiumMath.toRadians(tilted ? TILT_PITCH_DEG : TOP_DOWN_PITCH_DEG);
  camera.flyToBoundingSphere(new BoundingSphere(centre, 0), { offset: new HeadingPitchRange(camera.heading, pitch, range), duration: durationS });
}

/** A bare CesiumWidget: the engine only. The Viewer's widgets bundle Knockout, whose start-up evaluates a
 * string, which this page's Content-Security-Policy forbids; the clock controls are our own instead. */
export function createViewer(container: HTMLElement, creditContainer?: HTMLElement): CesiumWidget {
  // No ion token: nothing on this page may depend on a credential shipped to the browser (doc 04 §6). With no ion
  // service in use, the library is credited in words rather than with the ion logo.
  Ion.defaultAccessToken = "";
  CreditDisplay.cesiumCredit = new Credit('<a href="https://cesium.com/platform/cesiumjs/" target="_blank" rel="noopener noreferrer">CesiumJS</a>', true);
  const phone = isPhone();
  const terrain = createTerrain({ flatFromAfar: phone });
  const viewer = new CesiumWidget(container, {
    baseLayer: false,
    shouldAnimate: true,
    ...(phone ? { msaaSamples: PHONE_MSAA } : {}),
    // Drawn at the screen's own pixels (up to 1.5x), not the browser's CSS pixels stretched: on a 2x screen the
    // recommended resolution halves the globe's sharpness, labels and lines included.
    useBrowserRecommendedResolution: false,
    terrainProvider: terrain.provider,
    // No stock star photograph: the landing globe hangs in plain black (a real sky comes with the looks, phase 2).
    skyBox: false,
    // Credits sit in the page's own corner, under the caption at the bottom left, clear of the clock and the card.
    ...(creditContainer ? { creditContainer } : {}),
  });
  TERRAIN.set(viewer, terrain);
  // A wheel turned with the cursor on the canvas's exact centre must not stop the globe (cameraGuard.ts).
  skipTurnsAboutNoAxis(viewer.camera);
  followPixelRatio(viewer);
  const { scene } = viewer;
  // The sun and moon discs go with the stars; the globe is still lit by the real sun (scene.light), not by the disc.
  if (scene.sun) scene.sun.show = false;
  if (scene.moon) scene.moon.show = false;
  const globe = scene.globe;
  globe.baseColor = Color.fromCssColorString("#0b1016");
  globe.enableLighting = true;
  globe.dynamicAtmosphereLighting = true;
  globe.dynamicAtmosphereLightingFromSun = true;
  globe.showGroundAtmosphere = true;
  globe.lightingFadeOutDistance = LIGHTING_FADE.out;
  globe.lightingFadeInDistance = LIGHTING_FADE.in;
  globe.nightFadeOutDistance = NIGHT_FADE_OUT_M;
  globe.nightFadeInDistance = NIGHT_FADE_IN_M;

  const controller = scene.screenSpaceCameraController;
  // A trackpad pinch reaches the page as a wheel event with Ctrl held. Cesium swallows that event but only zooms
  // on a bare wheel, so pinching did nothing: map Ctrl+wheel to zoom too.
  controller.zoomEventTypes = [
    CameraEventType.RIGHT_DRAG,
    CameraEventType.WHEEL,
    CameraEventType.PINCH,
    { eventType: CameraEventType.WHEEL, modifier: KeyboardEventModifier.CTRL },
  ];
  controller.minimumZoomDistance = MIN_ZOOM_M;
  controller.maximumZoomDistance = MAX_ZOOM_M;
  viewer.camera.setView({ destination: homeView(new Date(), container.clientWidth, container.clientHeight) });
  return viewer;
}

/** Keeps the canvas at the screen's density, capped, as the window moves between screens or the page is zoomed (both
 * change ``devicePixelRatio``), and as a phone's globe starts and stops moving (phonePace.ts); gone with the scene. */
function followPixelRatio(viewer: CesiumWidget): void {
  let seen = 0, cap = 0;
  const apply = () => {
    const dpr = window.devicePixelRatio || 1;
    const most = pixelRatioCap(viewer);
    if (dpr === seen && most === cap) return;
    seen = dpr;
    cap = most;
    viewer.resolutionScale = resolutionScaleFor(dpr, most);
  };
  apply();
  // Before the drawn check, so a change at rest is drawn too (the resize asks for a frame).
  viewer.scene.preUpdate.addEventListener(apply);
}

/** The camera's height above the ellipsoid, km. */
export const cameraHeightKm = (viewer: CesiumWidget): number => viewer.camera.positionCartographic.height / 1000;

export { viewFade };

const ZOOM_IN_FACTOR = 0.5;
const ZOOM_OUT_FACTOR = 2;

/** One step of the zoom buttons or the +/− keys: halve or double the height, within the controller's limits.
 * The camera moves along its view line, so a tilted view keeps its centre and quick presses compound exactly. */
export function zoomStep(viewer: CesiumWidget, direction: 1 | -1): void {
  const camera = viewer.camera;
  const height = camera.positionCartographic.height;
  const target = Math.min(MAX_ZOOM_M, Math.max(MIN_ZOOM_M, height * (direction > 0 ? ZOOM_IN_FACTOR : ZOOM_OUT_FACTOR)));
  if (direction > 0) camera.zoomIn(height - target);
  else camera.zoomOut(target - height);
}

/** One imagery layer per registry entry and day (a daily layer's {date}), credited with the registry's attribution.
 * A ``wms`` source uses the same template provider: Cesium fills the tile's projected box into its URL. */
/** Providers at least one of whose tiles has arrived (of the close-up's: has been kept to draw). */
const arrived = new WeakSet<ImageryProvider>();

/** Whether any tile of this layer has arrived: a frame none of whose tiles ever came is missing, while one that drew
 * and then lost a few tiles is only unlucky (globe/useImagery.ts). */
export const anyTileArrived = (il: ImageryLayer): boolean => il.ready && arrived.has(il.imageryProvider);

/** A layer from a new host asks it for nothing until the visitor has turned the layer on (layers/ask.ts): until then
 * each request returns nothing, which Cesium takes as "try again later". */
function askFirst(provider: UrlTemplateImageryProvider, layer: Layer): void {
  const request = provider.requestImage.bind(provider);
  provider.requestImage = (x, y, level, req) => (mayAsk(layer) ? request(x, y, level, req) : undefined);
}

/** Note each tile that arrives, without changing what the provider returns to Cesium. */
function noteArrivals(provider: UrlTemplateImageryProvider): void {
  const request = provider.requestImage.bind(provider);
  provider.requestImage = (x, y, level, req) => {
    const image = request(x, y, level, req);
    image?.then((tile) => { if (tile) arrived.add(provider); }, () => { /* Cesium reports failures through errorEvent */ });
    return image;
  };
}

/** Cesium credits a layer that is switched on, whether or not its pictures come. The close-up is credited from its
 * first picture, before that is drawn: while none comes (Esri out of reach, or refusing the site's key) the mosaic on
 * view is not credited to Esri. */
function creditFromFirstTile(provider: UrlTemplateImageryProvider, credit: Credit): void {
  Object.defineProperty(provider, "credit", { get: () => (arrived.has(provider) ? credit : undefined) });
}

/** Points of the no-data picture that are compared, as Cesium's own ArcGIS provider picks them. */
const NO_DATA_PIXELS = [[0, 0], [200, 20], [20, 200], [80, 110], [160, 130]].map(([x, y]) => new Cartesian2(x, y));

const NO_DATA_RETRIES = 3;
const NO_DATA_RETRY_MS = 2000;

/** Where Esri has no picture it answers not with an error but with a grey "Map data not yet available" tile, which
 * would cover the mosaic: such a tile is dropped, and the level above drawn in its place. The reference picture (the
 * empty north-west corner at the deepest level) is asked for when the first tile arrives, never before, so until the
 * camera comes close the page asks Esri for nothing. ``onKept`` is told of each tile that is not dropped, just before
 * it is drawn. */
function noDataDiscard(url: string, deepest: number, onKept: () => void): TileDiscardPolicy {
  let policy: DiscardMissingTileImagePolicy | null = null;
  const reference = url.replace("{z}", String(deepest)).replace("{y}", "0").replace("{x}", "0");
  // Cesium gives up on the check for good when this one picture fails, so a lost request is asked again.
  const create = () => new DiscardMissingTileImagePolicy({
    missingImageUrl: new Resource({
      url: reference,
      retryAttempts: NO_DATA_RETRIES,
      retryCallback: () => new Promise<boolean>((again) => setTimeout(() => again(true), NO_DATA_RETRY_MS)),
    }),
    pixelsToCheck: NO_DATA_PIXELS,
  });
  return {
    isReady: () => (policy ??= create()).isReady(),
    shouldDiscardImage: (image) => {
      const drop = policy?.shouldDiscardImage(image) ?? false;
      if (!drop) onKept();
      return drop;
    },
  };
}

/** ``onTile`` is told of each of the close-up's tiles that is drawn. */
export function imageryLayerFor(layer: Layer, day: string, onTile: () => void = () => {}): ImageryLayer | null {
  const closeUp = layer.id === DETAIL_LAYER;
  // The close-up's credit is on screen while it is drawn (Esri asks for it); the others are one press away.
  const credit = new Credit(escapeHtml(withYear(layer.attribution, day)), closeUp);
  const tiles = layer.tiles;
  const options = {
    alpha: layer.opacity,
    dayAlpha: layer.lighting === "night" ? 0 : 1,
    nightAlpha: layer.lighting === "day" ? 0 : 1,
    brightness: layer.lighting === "night" ? NIGHT_LIGHTS_BRIGHTNESS : 1,
  };
  if (tiles.type === "tms-bundled") {
    return ImageryLayer.fromProviderAsync(
      TileMapServiceImageryProvider.fromUrl(buildModuleUrl("Assets/Textures/NaturalEarthII"), { credit }),
      options,
    );
  }
  const url = tileUrlFor(layer, day);
  if ((tiles.type === "xyz" || tiles.type === "wmts-kvp" || tiles.type === "wms") && url) {
    const provider: UrlTemplateImageryProvider = new UrlTemplateImageryProvider({
      url,
      maximumLevel: tiles.max_zoom,
      minimumLevel: tiles.min_zoom,
      tileWidth: tiles.tile_size,
      tileHeight: tiles.tile_size,
      credit,
      ...(closeUp ? { tileDiscardPolicy: noDataDiscard(url, tiles.max_zoom, () => { arrived.add(provider); onTile(); }) } : {}),
    });
    if (layer.ask_first) askFirst(provider, layer);
    if (tiles.temporal === "subdaily") noteArrivals(provider);
    if (closeUp) creditFromFirstTile(provider, credit);
    // A server whose tiles start at a deeper zoom (WorldCover: 6) is not asked for the coarse tiles above it, and the
    // layer is applied only to terrain tiles that fine (geographic level L matches Web Mercator zoom L + 1); otherwise
    // a whole-globe view would ask for thousands of its smallest tiles.
    const minimumTerrainLevel = tiles.min_zoom > 0 ? tiles.min_zoom - 1 : undefined;
    // A geostationary disc is drawn only where its satellite is the nearest of those drawn together (registry.py).
    const rectangle = tiles.lon_band ? Rectangle.fromDegrees(tiles.lon_band[0], -90, tiles.lon_band[1], 90) : undefined;
    return new ImageryLayer(provider, { ...options, minimumTerrainLevel, rectangle });
  }
  return null;
}

export interface FrameStats {
  frames: number;
  /** Frames drawn since the page started counting (``frames`` is the last 600 only). */
  drawn: number;
  medianMs: number;
  p95Ms: number;
}

/** Records frame-to-frame times after the scene renders; read by the end-to-end test. */
export function trackFrameTimes(viewer: CesiumWidget, keep = 600): { stats: () => FrameStats; stop: () => void } {
  const times: number[] = [];
  let last = performance.now();
  let drawn = 0;
  const remove = viewer.scene.postRender.addEventListener(() => {
    drawn += 1;
    const now = performance.now();
    times.push(now - last);
    if (times.length > keep) times.shift();
    last = now;
  });
  const stats = (): FrameStats => {
    const sorted = [...times].sort((a, b) => a - b);
    const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? NaN;
    return { frames: sorted.length, drawn, medianMs: at(0.5), p95Ms: at(0.95) };
  };
  return { stats, stop: remove };
}
