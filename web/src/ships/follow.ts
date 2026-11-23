// Following a ship (fusion phase 7, stage 2): the camera tracks a stand-in entity at the ship's mark (marks.ts, as the
// layer last drew it), from behind and above, with a trail of the positions seen this visit up to the clock's time.
// It lets go when Cesium does (a double click elsewhere, another follow), saying "let-go", or when the ship is no longer
// drawn at the clock's time, saying "not-drawn".

import { Cartesian3, Color, JulianDate } from "@cesium/core";
import { CallbackPositionProperty, CallbackProperty, ReferenceFrame, type CesiumWidget, type Entity } from "@cesium/engine";
import { FAMILY_INK } from "../globe/ink";
import type { Ship } from "./ais";
import type { ShipMark } from "./marks";

/** Where the camera starts: behind the ship and above it (m). */
const VIEW_FROM = new Cartesian3(0, -6000, 4500);
const TRAIL_PX = 2;
const TRAIL_ALPHA = 0.8;

export interface ShipFollow {
  stop: () => void;
}

export function followShip(viewer: CesiumWidget, mmsi: number, sources: { ship: () => Ship | null; mark: () => ShipMark | null },
  on: { lost: (why: "not-drawn" | "let-go") => void }): ShipFollow {
  let stopped = false;
  let lostSoon = false;
  const position = new CallbackPositionProperty((_t, result) => {
    const m = sources.mark();
    if (!m && !lostSoon && !stopped) { lostSoon = true; setTimeout(() => { if (!stopped) on.lost("not-drawn"); }, 0); }
    return m ? Cartesian3.fromDegrees(m.lon, m.lat, 0, undefined, result) : undefined;
  }, false, ReferenceFrame.FIXED);
  const trail = new CallbackProperty((time) => {
    const ship = sources.ship();
    const m = sources.mark();
    if (!ship || !m) return [];
    const ms = JulianDate.toDate(time ?? viewer.clock.currentTime).getTime();
    const seen = ship.fixes.filter((f) => f.atMs <= ms).map((f) => Cartesian3.fromDegrees(f.lon, f.lat, 0));
    return [...seen, Cartesian3.fromDegrees(m.lon, m.lat, 0)];
  }, false);
  const entity: Entity = viewer.entities.add({
    id: `follow-ship-${mmsi}`, position, viewFrom: VIEW_FROM,
    point: { pixelSize: 1, color: Color.TRANSPARENT },
    polyline: { positions: trail, width: TRAIL_PX, material: Color.fromCssColorString(FAMILY_INK.ship).withAlpha(TRAIL_ALPHA) },
  });
  // A flight still under way (opening the card flies to the ship) would end far off and leave the follow there.
  viewer.camera.cancelFlight();
  viewer.trackedEntity = entity;
  const stopLost = viewer.trackedEntityChanged.addEventListener(() => { if (viewer.trackedEntity !== entity) on.lost("let-go"); });
  viewer.scene.requestRender();
  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      stopLost();
      if (viewer.isDestroyed()) return;
      if (viewer.trackedEntity === entity) viewer.trackedEntity = undefined;
      viewer.entities.remove(entity);
      viewer.scene.requestRender();
    },
  };
}
