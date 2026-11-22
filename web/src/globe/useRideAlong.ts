import type { CesiumWidget } from "@cesium/engine";
import { useCallback, useEffect, useState } from "react";

/** "Ride along": the camera follows the selected satellite. It stops by itself when the card shows something
 * else or closes, when the satellite can no longer be drawn (its orbit data got too old for the clock), and when
 * Cesium lets go on its own (a double click elsewhere). */
export function useRideAlong(viewer: CesiumWidget | null, selected: number | null, canRide: boolean) {
  const [riding, setRiding] = useState<number | null>(null);

  const stop = useCallback(() => {
    if (viewer && !viewer.isDestroyed()) viewer.trackedEntity = undefined;
    setRiding(null);
  }, [viewer]);

  const start = useCallback((norad: number) => {
    const entity = viewer?.entities.getById(`sat-${norad}`);
    if (!viewer || !entity) return;
    // A flight still under way (opening the card flies to the satellite) would end far off and leave the ride there.
    viewer.camera.cancelFlight();
    viewer.trackedEntity = entity;
    setRiding(norad);
  }, [viewer]);

  useEffect(() => {
    if (riding !== null && (riding !== selected || !canRide)) stop();
  }, [riding, selected, canRide, stop]);

  useEffect(() => {
    if (!viewer) return;
    return viewer.trackedEntityChanged.addEventListener(() => { if (!viewer.trackedEntity) setRiding(null); });
  }, [viewer]);

  return { riding, start, stop };
}
