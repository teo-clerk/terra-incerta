// "Follow it" for the stations with a model (follow.ts): the state the object card shows, and the follow itself, which
// stops when the card shows something else or closes, when the station can no longer be drawn, and when Cesium lets
// go by itself.

import type { CesiumWidget } from "@cesium/engine";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CatalogueObject } from "./decode";
import type { CatalogueLayer } from "./layer";
import { followStation, STATION_MODELS, type Following } from "./follow";

export type FollowState = { norad: number; model: "loading" | "ready" | "failed" } | null;

export function useFollow(viewer: CesiumWidget | null, open: CatalogueObject | null, canFollow: boolean, layers: readonly CatalogueLayer[]) {
  const [state, setState] = useState<FollowState>(null);
  const following = useRef<Following | null>(null);

  const stop = useCallback(() => {
    following.current?.stop();
    following.current = null;
    setState(null);
  }, []);

  const start = useCallback((o: CatalogueObject) => {
    if (!viewer || viewer.isDestroyed() || !o.satrec || !STATION_MODELS[o.norad]) return;
    following.current?.stop();
    const norad = o.norad;
    const mark = (model: "ready" | "failed") => setState((s) => (s?.norad === norad ? { norad, model } : s));
    following.current = followStation(viewer, norad, o.satrec, { ready: () => mark("ready"), failed: () => mark("failed"), lost: stop });
    setState(following.current ? { norad, model: "loading" } : null);
  }, [viewer, stop]);

  useEffect(() => {
    if (state && (state.norad !== open?.norad || !canFollow)) stop();
  }, [state, open, canFollow, stop]);

  useEffect(() => () => { following.current?.stop(); following.current = null; }, [viewer]);

  // Once the model is drawn, the station's own catalogue point steps aside.
  const aside = state?.model === "ready" ? state.norad : null;
  useEffect(() => {
    layers.forEach((l) => l.stepAside(l.feed === "catalogue" ? aside : null));
  }, [layers, aside]);

  return { state, start, stop };
}
