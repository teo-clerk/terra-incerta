// How many catalogue objects each class holds, and how many of them are too old to draw at the clock's time: element
// age is measured against the clock, as the curated satellites' age gate is, so scrubbing far from the elements'
// epochs hides objects, and the Satellites tab says how many and why.

import { MAX_UNMEASURED_AGE_DAYS, uncertaintyInk, type Ink } from "../uncertainty/ink";
import { CLASS_ORDER, type SatelliteClass } from "./classes";
import type { CatalogueObject } from "./decode";

export type CatalogueKey = SatelliteClass | "starlink";

/** The switches' order: the classes in legend order, then Starlink, apart. */
export const CATALOGUE_KEYS: readonly CatalogueKey[] = [...CLASS_ORDER, "starlink"];

export const STARLINK_NAME = "Starlink";

const DAY_MS = 86_400_000;

/** Days from the elements' epoch to the clock's time: negative when the clock is before the epoch. */
export const elementAgeDays = (o: CatalogueObject, atMs: number): number => (atMs - o.epochMs) / DAY_MS;

/** How the object is drawn at the clock's time: its error is not measured, so it fades with age either side. */
export const inkAt = (o: CatalogueObject, atMs: number): Ink => uncertaintyInk({ kind: "unmeasured", ageDays: elementAgeDays(o, atMs) });

export interface Tally {
  total: number;
  tooOld: number;
}

export function tallies(objects: readonly CatalogueObject[], atMs: number): Partial<Record<CatalogueKey, Tally>> {
  const out: Partial<Record<CatalogueKey, Tally>> = {};
  for (const o of objects) {
    if (o.cls === null) continue;
    const t = out[o.cls] ?? { total: 0, tooOld: 0 };
    out[o.cls] = { total: t.total + 1, tooOld: t.tooOld + (inkAt(o, atMs).draw ? 0 : 1) };
  }
  return out;
}

export function hiddenSentence(t: Tally): string | null {
  if (t.tooOld === 0) return null;
  const its = t.tooOld === 1 ? "its elements are" : "their elements are";
  return `${t.tooOld} not drawn at this time: ${its} more than ${MAX_UNMEASURED_AGE_DAYS} days from the clock's time.`;
}
