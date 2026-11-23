// What a ship's mark is at the clock's time (fusion phase 7, stage 1): where it is from the reports seen this visit,
// which way it points, and how strongly it is drawn as its report ages (the shared rule, uncertainty/ink.ts).

import type { FamilySpan } from "../feeds/spans";
import { movingInk } from "../uncertainty/ink";
import { KEEP_SILENT_MS, type Fleet, type Ship } from "./ais";
import { fixAtOrBefore, shipPositionAt } from "./motion";

/** Below this a ship's course over the ground is noise, so a ship giving no heading is drawn without a direction. */
const COURSE_FROM_KN = 1;

export interface ShipMark {
  lat: number;
  lon: number;
  /** Clockwise from north; null when the ship gives no direction that can be believed. */
  directionDeg: number | null;
  alpha: number;
  /** How old, by the clock, the report drawn is. */
  ageMs: number;
  /** How far it could have gone since its newest report at its reported speed (km), drawn as a ring there; null
   * between two reports (both are known) or when no speed is believed. */
  reachKm: number | null;
}

const KNOT_MPS = 1852 / 3600;

/** The direction a ship points: its heading, else its course while it moves. Its newest report's, whatever the time. */
function directionOf(ship: Ship): number | null {
  const { headingDeg, courseDeg, speedKn } = ship.last;
  if (headingDeg !== null) return headingDeg;
  return speedKn !== null && speedKn >= COURSE_FROM_KN ? courseDeg : null;
}

/** A ship's mark at the clock's time `tMs`, with the time now `nowMs`, or null when it is not drawn then. Behind now
 * the clock replays this visit's reports, aged by the clock. Ahead of now there is nothing from the future: each ship
 * is where it last reported, aged by the time now (the clock plays at 60 times by default, an hour ahead within a
 * minute, so ships aged by the clock would all be gone). */
export function shipMarkAt(ship: Ship, tMs: number, nowMs: number): ShipMark | null {
  const at = Math.min(tMs, nowMs);
  const fix = fixAtOrBefore(ship.fixes, at);
  if (!fix) return null;
  const ageMs = at - fix.atMs;
  const held = fix === ship.fixes[ship.fixes.length - 1];
  const speed = held && ship.last.speedKn !== null ? ship.last.speedKn * KNOT_MPS : null;
  const ink = movingInk({ ageMs, speedMps: speed, limitMs: KEEP_SILENT_MS });
  const where = ink.draw ? shipPositionAt(ship.fixes, at) : null;
  if (!where) return null;
  return { lat: where.lat, lon: where.lon, directionDeg: directionOf(ship), alpha: ink.alpha, ageMs, reachKm: ink.reachKm };
}

const hhmm = (ms: number) => new Date(ms).toISOString().slice(11, 16);

/** The span of time the ships have something drawn in: from the oldest report seen this visit on (ahead of now, ships
 * are as last reported). Null before any ship is in. */
export function shipsSpan(fleet: Fleet): FamilySpan | null {
  let from = Number.POSITIVE_INFINITY;
  for (const s of fleet.values()) from = Math.min(from, s.fixes[0]?.atMs ?? Number.POSITIVE_INFINITY);
  if (!Number.isFinite(from)) return null;
  return { label: "ships", fromMs: from, toMs: Number.POSITIVE_INFINITY, covers: `the time since ${hhmm(from)} UTC, from this visit's first report` };
}
