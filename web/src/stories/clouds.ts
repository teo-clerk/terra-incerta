// Which disc of the clouds row sees a storm well enough for its story (fusion phase 6, stage 3). The row draws three
// geostationary discs, each between the longitudes where its satellite is the nearest of the three (lon_band in
// configs/layers.yaml), and those bands tile every longitude. A disc's own view does not: over Africa and the Indian
// Ocean the nearest of the three is too far round the Earth to see (Meteosat's rows do, and stories leave those out
// so a story asks no new site). So the test is the angle from the satellite's sub-point, not the band.

import { inBand } from "../layers/value";

/** The clouds row: one switch for the three discs. */
export const CLOUD_ROW = "goes_east_infrared";

/** Each disc's row and its satellite's longitude over the equator (the rows' descriptions give them). */
export const DISCS: readonly { row: string; name: string; subLon: number }[] = [
  { row: "goes_east_infrared", name: "GOES-East", subLon: -75.2 },
  { row: "goes_west_infrared", name: "GOES-West", subLon: -137.2 },
  { row: "himawari_infrared", name: "Himawari-9", subLon: 140.7 },
];

/** Farther than this from the sub-point (an angle at the Earth's centre) a disc sees the clouds too slanted to tell. */
export const MAX_VIEW_DEG = 65;

const RAD = Math.PI / 180;

/** The disc drawn over (lat, lon) if it sees there well, else null. */
export function cloudDisc(lat: number, lonIn: number, layers: readonly { id: string; tiles: { lon_band?: readonly [number, number] | null } }[]):
  { name: string } | null {
  const lon = ((((lonIn + 180) % 360) + 360) % 360) - 180;
  for (const d of DISCS) {
    const row = layers.find((l) => l.id === d.row);
    if (!row || !inBand(row, lon)) continue;
    const angle = Math.acos(Math.cos(lat * RAD) * Math.cos((lon - d.subLon) * RAD)) / RAD;
    return angle <= MAX_VIEW_DEG ? { name: d.name } : null;
  }
  return null;
}
