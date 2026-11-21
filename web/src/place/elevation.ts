// The height of a clicked point, in words a stranger can use and with the caveats the data carries.

export type Elevation = { status: "loading" } | { status: "failed" } | { status: "ready"; metres: number };

const fmt = (m: number) => Math.round(Math.abs(m)).toLocaleString("en-GB");

/** "812 m above sea level" / "3,410 m below sea level, on the sea floor" / "At sea level". */
export function elevationText(metres: number): string {
  if (Math.abs(metres) < 1) return "At sea level";
  return metres > 0 ? `${fmt(metres)} m above sea level` : `${fmt(metres)} m below sea level`;
}

/** Below sea level is either the sea floor (from coarse bathymetry) or dry land like the Dead Sea shore: the
 * tiles cannot tell which, so the wording does not guess. */
export const ELEVATION_NOTE =
  "From Terrain Tiles on AWS Open Data: about 30 m detail on most land (SRTM, EU-DEM, 3DEP), much coarser at sea (ETOPO1, about 2 km), where the depth is read from a coarser zoom because the finer ocean tiles carry striped errors (so is any ground more than 50 m below sea level, like the Dead Sea shore). The 3D ground on the globe is drawn no lower than sea level.";
