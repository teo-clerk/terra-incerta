// What the globe draws and how it answers the pointer: the fleet and its paint, the clock window, the place sign,
// and clicks matched in screen space (picking.ts) so every marker opens a card.

import { Cartesian3, Cartographic, ClockRange, JulianDate, Math as CesiumMath } from "@cesium/core";
import { SceneTransforms, ScreenSpaceEventHandler, ScreenSpaceEventType, type CesiumWidget } from "@cesium/engine";
import { useEffect, useRef, useState } from "react";
import type { EventLayer } from "../events/entities";
import { FONT } from "./ink";
import { textWidth } from "./measure";
import { addPlaceSign, addSatellites, type SatelliteLayer } from "../satellites/entities";
import type { ErrorLaw, GroundPoint, Tracked } from "../satellites/orbit";
import { dataUrl, fetchJson } from "../lib/data";
import type { PlaceIndex } from "../place/search";
import { isBasemap, type Box } from "./basemap";
import { addMapLayer, type MapLayer } from "./mapLayer";
import { HIT_RADIUS_PX, hitTest, marksFirst, type Nearable, type ScreenPoint } from "./picking";

const DAY_MS = 86_400_000;
const CLOCK_DAYS_AFTER_EPOCH = 30;
/** How far back the clock's scrubber reaches: daily layers can be followed this far, satellites only within their limit. */
const CLOCK_DAYS_BACK = 30;

/** Labels and the place sign are drawn into canvases: wait for the faces, or the fallback font is baked in. */
export function useFontsReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    Promise.all(Object.values(FONT).map((font) => document.fonts.load(font)))
      .catch(() => undefined)
      .finally(() => { if (live) setReady(true); });
    return () => { live = false; };
  }, []);
  return ready;
}

/** The fleet on the globe, and the clock window: from 30 days ago (for the daily layers) to 30 days after the
 * oldest epoch. Outside each satellite's age limit its footprint is withdrawn, and the strip hatches that span. */
export function useSatelliteLayer(viewer: CesiumWidget | null, ready: boolean, tracked: Tracked[], errorLaw: ErrorLaw | null,
  onWindow: (w: { start: Date; stop: Date }) => void): SatelliteLayer | null {
  const [layer, setLayer] = useState<SatelliteLayer | null>(null);
  const onWindowRef = useRef(onWindow);
  useEffect(() => { onWindowRef.current = onWindow; }, [onWindow]);
  useEffect(() => {
    if (!viewer || !ready || tracked.length === 0) return;
    const oldest = Math.min(...tracked.map((t) => t.epoch.getTime()));
    const clock = viewer.clock;
    clock.startTime = JulianDate.fromDate(new Date(Math.min(Date.now(), oldest) - CLOCK_DAYS_BACK * DAY_MS));
    clock.stopTime = JulianDate.fromDate(new Date(oldest + CLOCK_DAYS_AFTER_EPOCH * DAY_MS));
    clock.currentTime = JulianDate.now();
    clock.clockRange = ClockRange.CLAMPED;
    clock.multiplier = 60;
    onWindowRef.current({ start: JulianDate.toDate(clock.startTime), stop: JulianDate.toDate(clock.stopTime) });
    const added = addSatellites(viewer, tracked, errorLaw);
    setLayer(added);
    return () => { added.stop(); setLayer(null); };
  }, [viewer, ready, tracked, errorLaw]);
  return layer;
}

/** The open card's place, as a dot with its name on a pill; nothing while no card is open (the landing globe). */
export function usePlaceSign(viewer: CesiumWidget | null, ready: boolean, point: GroundPoint, text: string, shown: boolean): void {
  useEffect(() => {
    if (!viewer || !ready || !shown) return;
    return addPlaceSign(viewer, point, text);
  }, [viewer, ready, point, text, shown]);
}

export interface PickHandlers {
  onMarkers: (hits: ScreenPoint[], x: number, y: number) => void;
  onGround: (lat: number, lon: number) => void;
}

export function groundAt(viewer: CesiumWidget, position: { x: number; y: number }): { lat: number; lon: number } | null {
  const { scene, camera } = viewer;
  const ray = camera.getPickRay(position as never);
  const hit = (ray && scene.globe.pick(ray, scene)) || camera.pickEllipsoid(position as never, scene.globe.ellipsoid);
  if (!hit) return null;
  const c = Cartographic.fromCartesian(hit);
  return { lat: CesiumMath.toDegrees(c.latitude), lon: CesiumMath.toDegrees(c.longitude) };
}

const idOf = (marker: string | null, prefix: string): string | null => (marker?.startsWith(prefix) ? marker.slice(prefix.length) : null);

/** At most this many markers are offered in the chooser under a click. */
const MAX_CHOICES = 10;

/** Click: the markers under the pointer (satellites, event pins and catalogue objects; a chooser if there are
 * several), else the ground. Hover: the marker under the pointer keeps its label and the cursor says it can be
 * clicked. Catalogue objects answer for themselves (``near``), so a pointer move never projects thousands. */
export function usePicking(viewer: CesiumWidget | null, satellites: SatelliteLayer | null, events: EventLayer | null,
  objects: readonly Nearable[], selected: { norad: number | null; event: string | null }, handlers: PickHandlers): void {
  const handlersRef = useRef(handlers);
  useEffect(() => { handlersRef.current = handlers; }, [handlers]);
  const selectedRef = useRef(selected);
  const hovered = useRef<string | null>(null);
  const { norad, event } = selected;
  useEffect(() => {
    selectedRef.current = { norad, event };
    const sat = idOf(hovered.current, "sat-");
    satellites?.highlight(norad, sat === null ? null : Number(sat));
    events?.highlight(event, idOf(hovered.current, "evt-"));
  }, [satellites, events, norad, event]);

  useEffect(() => {
    if (!viewer) return;
    const canvas = viewer.scene.canvas;
    const markers = (): ScreenPoint[] => [...(satellites?.screenPoints() ?? []), ...(events?.screenPoints() ?? [])];
    const under = (x: number, y: number, radius: number): ScreenPoint[] => {
      const own = hitTest(markers(), x, y, radius).map((p) => ({ p, d: Math.hypot(p.x - x, p.y - y) }));
      const near = objects.flatMap((l) => l.near(x, y, radius))
        .map((h) => ({ p: { id: h.id, kind: h.kind, label: h.label, x: h.x, y: h.y }, d: h.d, beneath: h.beneath }));
      return marksFirst<{ p: ScreenPoint; d: number; beneath?: boolean }>([...own, ...near]).sort((a, b) => a.d - b.d || a.p.label.localeCompare(b.p.label)).slice(0, MAX_CHOICES).map(({ p }) => p);
    };
    let touch = false;
    let frame = 0;
    const onPointer = (e: PointerEvent) => { touch = e.pointerType === "touch"; };
    canvas.addEventListener("pointerdown", onPointer);
    const handler = new ScreenSpaceEventHandler(canvas);
    handler.setInputAction((e: ScreenSpaceEventHandler.PositionedEvent) => {
      const { x, y } = e.position;
      const hits = under(x, y, touch ? HIT_RADIUS_PX.touch : HIT_RADIUS_PX.mouse);
      if (hits.length) { handlersRef.current.onMarkers(hits, x, y); return; }
      const ground = groundAt(viewer, e.position);
      if (ground) handlersRef.current.onGround(ground.lat, ground.lon);
    }, ScreenSpaceEventType.LEFT_CLICK);
    handler.setInputAction((e: ScreenSpaceEventHandler.MotionEvent) => {
      if (frame) return;
      const { x, y } = e.endPosition;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const hit = under(x, y, HIT_RADIUS_PX.mouse)[0] ?? null;
        canvas.style.cursor = hit ? "pointer" : "";
        const id = hit?.id ?? null;
        if (id === hovered.current) return;
        hovered.current = id;
        const sat = idOf(id, "sat-");
        satellites?.highlight(selectedRef.current.norad, sat === null ? null : Number(sat));
        events?.highlight(selectedRef.current.event, idOf(id, "evt-"));
      });
    }, ScreenSpaceEventType.MOUSE_MOVE);
    return () => {
      cancelAnimationFrame(frame);
      handler.destroy();
      canvas.removeEventListener("pointerdown", onPointer);
      canvas.style.cursor = "";
    };
  }, [viewer, satellites, events, objects]);
}

/** A satellite's label sits to the right of its marker: the box a town name must not cover. */
/** Each satellite's dot, and its name beside it when one is drawn: city names keep clear of both. */
function satelliteBoxes(layer: SatelliteLayer | null): Box[] {
  if (!layer) return [];
  return layer.screenPoints().map((p) => {
    const named = layer.nameShown(Number(p.id.slice(4)));
    return { x: p.x - 10, y: p.y - 11, w: named ? 28 + textWidth(p.label, FONT.label) : 20, h: 22 };
  });
}

/** Panels floating over the globe hide whatever is under them: names are not placed there. The header is one of them:
 * the canvas runs on under it. */
const COVERING = ".topbar, .hud-top, .card, .hud-corner, .credits, .zoom-plates, .clock-pill, .clock-pop, .invitation, .chooser";
function coveredBoxes(canvas: HTMLCanvasElement): Box[] {
  const origin = canvas.getBoundingClientRect();
  return [...document.querySelectorAll(COVERING)].map((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
  });
}

/** The place sign stands above its point, with the point's dot under it. */
function signBox(viewer: CesiumWidget, sign: { point: GroundPoint; text: string } | null): Box[] {
  if (!sign) return [];
  const win = SceneTransforms.worldToWindowCoordinates(viewer.scene, Cartesian3.fromDegrees(sign.point.lon, sign.point.lat, 0));
  if (!win) return [];
  const w = Math.max(90, textWidth(sign.text, FONT.sign) + 32);
  return [{ x: win.x - w / 2, y: win.y - 60, w, h: 72 }];
}

/** Borders, coastlines and names drawn by the page (mapLayer.ts), shown while the names layer is on and let in as far
 * as ``level`` says (globe/reveal.ts: held back on the landing globe). A failed download leaves the globe without them
 * and says nothing more: the imagery still shows where things are. */
export function useMapLayer(viewer: CesiumWidget | null, fontsReady: boolean, on: boolean, level: number, places: PlaceIndex | null,
  satellites: SatelliteLayer | null, sign: { point: GroundPoint; text: string } | null): { failed: boolean; layer: MapLayer | null } {
  const [layer, setLayer] = useState<MapLayer | null>(null);
  const [failed, setFailed] = useState(false);
  const satellitesRef = useRef(satellites);
  const signRef = useRef(sign);
  useEffect(() => { satellitesRef.current = satellites; signRef.current = sign; }, [satellites, sign]);
  useEffect(() => {
    // Names are drawn into canvases: before the face loads, the fallback font would be baked into them.
    if (!viewer || !fontsReady) return;
    const controller = new AbortController();
    let made: MapLayer | null = null;
    fetchJson(dataUrl("basemap.json"), isBasemap, controller.signal)
      .then((basemap) => {
        if (viewer.isDestroyed()) return;
        made = addMapLayer(viewer, basemap, () => [
          ...coveredBoxes(viewer.scene.canvas), ...signBox(viewer, signRef.current), ...satelliteBoxes(satellitesRef.current),
        ]);
        setLayer(made);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => { controller.abort(); made?.stop(); setLayer(null); };
  }, [viewer, fontsReady]);
  useEffect(() => { layer?.setVisible(on); }, [layer, on]);
  useEffect(() => { layer?.setReveal(level); }, [layer, level]);
  useEffect(() => { layer?.setPlaces(places); }, [layer, places]);
  return { failed, layer };
}
