// The wind on the globe page (fusion phase 5, stage 3): nothing at landing; its code and file arrive the first time
// its switch is turned on. Then it is drawn at the clock's time, moving or (reduced motion) still, with a plate.

import { createElement, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CesiumWidget } from "@cesium/engine";
import { useLazyFamily } from "../families/useLazyFamily";
import type { FamilySpan } from "../feeds/spans";

type Family = typeof import("./windFamily");
export type WindState = "off" | "loading" | "ready" | "failed";

/** What the row and the plate say while the file loads or after it failed. */
export const WIND_STATUS: Record<WindState, string> = {
  off: "", ready: "", loading: "Loading the wind forecast…", failed: "The wind forecast did not load.",
};

export interface WindView {
  state: WindState;
  plate: ReactNode | null;
  span: FamilySpan | null;
  retry: () => void;
}

type Options = {
  on: boolean;
  atMs: number;
  reduceMotion: boolean;
  plateActive: boolean;
  onOpenLayers: () => void;
};

export function useWind(viewer: CesiumWidget | null, { on, atMs, reduceMotion, plateActive, onOpenLayers }: Options): WindView {
  const { module: family, load, retry } = useLazyFamily(on, () => import("./windFamily"), (f, signal) => f.loadWind(signal));
  const data = load.state === "ready" ? load.data : null;
  const form = reduceMotion ? "still" : "particles";
  const [layer, setLayer] = useState<ReturnType<Family["addWind"]> | null>(null);
  useEffect(() => {
    if (!viewer || !family || !data || !on) return;
    const l = family.addWind(viewer, data.steps);
    setLayer(l);
    return () => { l.stop(); setLayer(null); };
  }, [viewer, family, data, on]);
  useEffect(() => { layer?.setForm(form); }, [layer, form]);
  useEffect(() => { layer?.setTime(atMs); }, [layer, atMs]);
  const span = useMemo(() => (on && family && data ? family.windSpan(data) : null), [on, family, data]);
  const state: WindState = !on ? "off" : data ? "ready" : load.state === "failed" ? "failed" : "loading";
  // Until the file is in, a plate says so (the row that also does is gone once the drawer closes).
  const plate = !on ? null : family && data
    ? createElement(family.WindPlate, { viewer, wind: data, atMs, form, active: plateActive, onOpenLayers })
    : createElement("section", { className: "plate key-plate", "aria-label": "Key for the wind at 10 m" },
      createElement("button", { type: "button", className: "key-head link-button", onClick: onOpenLayers }, "Wind at 10 m"),
      createElement("span", { className: "plate-when", role: "status" }, WIND_STATUS[state]));
  return { state, plate, span, retry };
}
