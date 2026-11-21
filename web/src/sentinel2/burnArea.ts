// The burned area of a fire, counted once over the whole searched box: both pictures' burn bands and masks at the
// files' 40 m overviews (about 1 to 2 MB in all for the box, nominally 20 km and up to about 30 km once snapped), sampled in a worker at 500 × 500 evenly spread points.

import type { AreaDone, AreaJob } from "./runner";
import type { SeverityCounts } from "./severity";
import type { SceneTiles } from "./tiles";

/** The overview counted on: coarse enough to stay near a megabyte or two, fine enough for a fire's shape. */
export const AREA_GROUND_M = 40;
/** Samples across and down the box: 40 to 60 m apart over a 20 to 30 km box, close to the 40 m pixels, so each is about equally likely. */
export const AREA_SAMPLES = 500;

const BURN_FILES = ["nir08", "swir22", "scl"] as const;

export interface BurnArea {
  counts: SeverityCounts;
  /** Metres per pixel of the overview counted on. */
  resM: number;
}

export async function measureBurn(after: SceneTiles, before: SceneTiles, pool: { area(job: AreaJob): Promise<AreaDone> }): Promise<BurnArea> {
  const [a, b] = await Promise.all([after.regionFiles(BURN_FILES, AREA_GROUND_M), before.regionFiles(BURN_FILES, AREA_GROUND_M)]);
  const done = await pool.area({ region: after.region, zone: after.scene.zone, n: AREA_SAMPLES, after: a, before: b });
  return { counts: done.counts, resM: a.nir08.resX };
}
