// Departures are expensive enough (an SGP4 search per satellite) that the pass times are recomputed only when the
// place, the fleet or the error model changes, when the clock jumps, when the soonest departure has left, or when a
// satellite's orbit data crosses its age limit. Between those the rows just count down, and whether a pass is
// happening now is read from the clock on every render.

import { useState } from "react";
import type { ErrorModel } from "../lib/types";
import type { GroundPoint, Tracked } from "../satellites/orbit";
import { departures, nextGateChange, withLiveStatus, type Departure } from "./departures";

const DEPARTED_AFTER_MS = 90_000;
const JUMP_MS = 6 * 3_600_000;

interface Computed {
  sats: Tracked[];
  key: string;
  errorModel: ErrorModel | null;
  at: number;
  soonest: number;
  gateChange: number;
  rows: Departure[];
}

function due(c: Computed | null, sats: Tracked[], key: string, errorModel: ErrorModel | null, nowMs: number): boolean {
  if (!c || c.sats !== sats || c.key !== key || c.errorModel !== errorModel) return true;
  return Math.abs(nowMs - c.at) > JUMP_MS || nowMs < c.at || nowMs > c.soonest + DEPARTED_AFTER_MS || nowMs >= c.gateChange;
}

function compute(sats: Tracked[], point: GroundPoint, key: string, errorModel: ErrorModel | null, nowMs: number): Computed {
  const now = new Date(nowMs);
  const rows = departures(sats, point, now, errorModel);
  // Never earlier than now: a pass already under way must not make the next render recompute again at once.
  const soonest = Math.max(nowMs, rows.find((r) => r.at)?.at?.getTime() ?? Number.POSITIVE_INFINITY);
  return { sats, key, errorModel, at: nowMs, soonest, gateChange: nextGateChange(sats, now), rows };
}

export function useDepartures(sats: Tracked[], point: GroundPoint, now: Date, errorModel: ErrorModel | null): Departure[] {
  const key = `${point.lat.toFixed(4)},${point.lon.toFixed(4)}`;
  const nowMs = now.getTime();
  const [computed, setComputed] = useState<Computed | null>(null);
  // Adjusting state while rendering (React's documented pattern for derived state): the recompute happens in this
  // render and React re-renders at once with the stored result, so no stale rows are ever shown.
  let current = computed;
  if (due(computed, sats, key, errorModel, nowMs)) {
    current = compute(sats, point, key, errorModel, nowMs);
    setComputed(current);
  }
  return withLiveStatus(current!.rows, now);
}
