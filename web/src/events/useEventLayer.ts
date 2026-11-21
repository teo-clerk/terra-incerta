// The event pins on the globe: one layer per globe, told which events to draw as each feed arrives, and which kinds
// the drawer has switched off.

import type { CesiumWidget } from "@cesium/engine";
import { useEffect, useState } from "react";
import { addEvents, type EventLayer } from "./entities";
import type { EarthEvent, EventKind } from "./types";

export function useEventLayer(viewer: CesiumWidget | null, events: readonly EarthEvent[], kinds: Readonly<Record<EventKind, boolean>>): EventLayer | null {
  const [layer, setLayer] = useState<EventLayer | null>(null);
  useEffect(() => {
    if (!viewer) return;
    const made = addEvents(viewer);
    setLayer(made);
    return () => { made.stop(); setLayer(null); };
  }, [viewer]);
  useEffect(() => { layer?.update(events); }, [layer, events]);
  useEffect(() => { layer?.setKinds(kinds); }, [layer, kinds]);
  return layer;
}
