import { useMemo } from "react";
import { issuedFrom } from "../fieldguide/departures";
import type { Loaded } from "../lib/data";
import type { ElementsFile, SatelliteRecord } from "../lib/types";
import { track, type Tracked } from "../satellites/orbit";

const DAY_MS = 86_400_000;

export interface Fleet {
  /** Satellites with usable orbit elements. */
  tracked: Tracked[];
  /** Records listed without elements: shown in the list, never drawn. */
  missing: SatelliteRecord[];
  errorModel: ElementsFile["error_model"] | null;
  /** The orbit data the forecasts are issued from (the oldest epoch in use). */
  issued: Date | null;
  /** When the first footprint-drawing satellite's elements pass their age limit. */
  withdrawAt: Date | null;
  /** Going back in time, when the first footprint-drawing satellite's elements are too far in its future. */
  withdrawBefore: Date | null;
  find: (norad: number) => SatelliteRecord | null;
}

/** The fleet from the elements file, propagators built once per file. */
export function useFleet(elements: Loaded<ElementsFile>): Fleet {
  return useMemo(() => {
    const satellites = elements.status === "ready" ? elements.data.satellites : [];
    const all = satellites.map((s) => ({ s, t: track(s) }));
    const tracked = all.flatMap((x) => (x.t ? [x.t] : []));
    const missing = all.filter((x) => !x.t).map((x) => x.s);
    const drawing = tracked.filter((t) => t.record.draws_footprint);
    const ends = drawing.map((t) => t.epoch.getTime() + t.record.age_limit_days * DAY_MS);
    const starts = drawing.map((t) => t.epoch.getTime() - t.record.age_limit_days * DAY_MS);
    return {
      tracked,
      missing,
      errorModel: elements.status === "ready" ? elements.data.error_model : null,
      issued: issuedFrom(tracked),
      withdrawAt: ends.length ? new Date(Math.min(...ends)) : null,
      withdrawBefore: starts.length ? new Date(Math.max(...starts)) : null,
      find: (norad: number) => satellites.find((s) => s.norad === norad) ?? null,
    };
  }, [elements]);
}
