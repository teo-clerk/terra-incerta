import type { CesiumWidget } from "@cesium/engine";
import { useEffect, useState } from "react";
import { terrainOf } from "../globe/cesium";
import type { Elevation } from "./elevation";

/** The ground height at a point, read from the same tiles as the 3D relief. Off while ``lat``/``lon`` are null. */
export function useElevation(viewer: CesiumWidget | null, lat: number | null, lon: number | null): Elevation {
  const [state, setState] = useState<{ key: string; value: Elevation } | null>(null);
  const key = lat === null || lon === null ? null : `${lat.toFixed(5)},${lon.toFixed(5)}`;
  useEffect(() => {
    const terrain = viewer ? terrainOf(viewer) : undefined;
    if (!terrain || key === null || lat === null || lon === null) return;
    let live = true;
    terrain.elevationAt(lat, lon)
      .then((metres) => { if (live) setState({ key, value: Number.isFinite(metres) ? { status: "ready", metres } : { status: "failed" } }); })
      .catch(() => { if (live) setState({ key, value: { status: "failed" } }); });
    return () => { live = false; };
  }, [viewer, key, lat, lon]);
  return state && state.key === key ? state.value : { status: "loading" };
}
