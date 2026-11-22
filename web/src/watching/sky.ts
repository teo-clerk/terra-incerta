// What is watching a place, from the catalogue (fusion phase 3, stage 5): the navigation satellites above it now, by
// constellation (for "Galileo over your head" and its sky plot), and the passes it can see with the eye in the next
// day (Sky tonight), worked out in idle slices so the page stays responsive.

import type { CatalogueObject } from "../catalogue/decode";
import { lookAnglesAt, passesWithin, type Pass } from "./passes";

export type Constellation = "GPS" | "GLONASS" | "Galileo" | "BeiDou";
export const CONSTELLATIONS: readonly Constellation[] = ["Galileo", "GPS", "GLONASS", "BeiDou"];
const BY_GROUP: Record<string, Constellation> = { "gps-ops": "GPS", "glo-ops": "GLONASS", galileo: "Galileo", beidou: "BeiDou" };
/** A navigation satellite counts as overhead above this elevation: lower, buildings and terrain usually hide it. */
export const OVERHEAD_MIN_ELEV_DEG = 10;
/** The two crewed stations Sky tonight always looks for, beside CelesTrak's "visual" group. */
export const STATION_NORADS: readonly number[] = [25544, 48274];
const SLICE_MS = 8;

export const constellationOf = (o: CatalogueObject): Constellation | null =>
  o.groups.map((g) => BY_GROUP[g]).find((c): c is Constellation => c !== undefined) ?? null;

export interface SkyPoint {
  norad: number;
  name: string;
  constellation: Constellation;
  azDeg: number;
  elDeg: number;
}

/** The navigation satellites above the place's horizon at ``atMs``, highest first. */
export function gnssSky(objects: readonly CatalogueObject[], latDeg: number, lonDeg: number, atMs: number): SkyPoint[] {
  const out: SkyPoint[] = [];
  for (const o of objects) {
    const constellation = constellationOf(o);
    if (!constellation || !o.satrec) continue;
    const look = lookAnglesAt(o.satrec, atMs, latDeg, lonDeg);
    if (look && look.elevDeg >= 0) out.push({ norad: o.norad, name: o.name, constellation, azDeg: look.azDeg, elDeg: look.elevDeg });
  }
  return out.sort((a, b) => b.elDeg - a.elDeg);
}

export const overhead = (sky: readonly SkyPoint[], c: Constellation) => sky.filter((p) => p.constellation === c && p.elDeg >= OVERHEAD_MIN_ELEV_DEG).length;

export interface TonightPass extends Pass {
  norad: number;
  name: string;
}

/** Orbits slower than this (periods over six hours: navigation and geostationary heights) are too far to see with the
 * eye, and one in view for the whole day would make a long search. */
const MIN_TONIGHT_REVS_PER_DAY = 4;

/** The objects Sky tonight looks at: CelesTrak's "visual" group (the brightest) and the two stations, in orbits low
 * enough to see. */
const HOUR_MS = 3_600_000;
/** Sky tonight is worked out for blocks of six hours of clock time, so a day ahead of the clock is always in it: from
 * half an hour before the block (a pass under way at its start keeps its true rise and direction) to half an hour past
 * thirty hours (a pass rising just inside the day keeps its true set). */
const TONIGHT_BLOCK_MS = 6 * HOUR_MS;
const TONIGHT_LEAD_MS = HOUR_MS / 2;
const TONIGHT_SPAN_H = 31;

/** The block of clock time ``clockMs`` is in, and the span Sky tonight searches for it. */
export function tonightWindow(clockMs: number): { block: number; fromMs: number; hours: number } {
  const block = Math.floor(clockMs / TONIGHT_BLOCK_MS) * TONIGHT_BLOCK_MS;
  return { block, fromMs: block - TONIGHT_LEAD_MS, hours: TONIGHT_SPAN_H };
}

export const tonightCandidates = (objects: readonly CatalogueObject[]) =>
  objects.filter((o) => o.satrec && o.meanMotion >= MIN_TONIGHT_REVS_PER_DAY && (o.groups.includes("visual") || STATION_NORADS.includes(o.norad)));

/** Passes in the next day that can be seen with the eye from the place, by time of rising; worked out a few objects
 * at a time between frames. Rejects with the signal's reason when aborted. */
export function skyTonight(candidates: readonly CatalogueObject[], latDeg: number, lonDeg: number, fromMs: number, signal: AbortSignal, hours = 24): Promise<TonightPass[]> {
  return new Promise((resolve, reject) => {
    const found: TonightPass[] = [];
    let next = 0;
    const slice = () => {
      if (signal.aborted) { reject(signal.reason); return; }
      const start = performance.now();
      while (next < candidates.length && performance.now() - start < SLICE_MS) {
        const o = candidates[next++];
        for (const p of passesWithin({ satrec: o.satrec!, latDeg, lonDeg, fromMs, horizonHours: hours, requireVisible: true })) {
          found.push({ ...p, norad: o.norad, name: o.name });
        }
      }
      if (next < candidates.length) { setTimeout(slice, 0); return; }
      resolve(found.sort((a, b) => a.riseMs - b.riseMs));
    };
    slice();
  });
}
