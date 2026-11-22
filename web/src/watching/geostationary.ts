// The geostationary weather satellites whose pictures this site draws, and how each sees a place (fusion phase 5,
// stage 5): how high it stands in the place's sky, in which direction, and how far from straight down it looks. Pure
// geometry on a round Earth from the satellites' nominal longitudes (their rows in configs/layers.yaml), good to about
// a degree (a round Earth's latitude is not the map's, by up to 0.2°, and its radius varies by up to 21 km, which
// matters most near the horizon); a satellite drifts a little around its slot, which changes nothing here.

import { compassWords } from "./compass";

const EARTH_RADIUS_KM = 6371;
/** A geostationary orbit's radius from the Earth's centre. */
const GEO_RADIUS_KM = 42_164;
const DEG = Math.PI / 180;

/** Below this elevation a satellite's view of the place is too slanted to use (the plan's threshold). */
export const WELL_SEEN_DEG = 10;

export interface Geostationary {
  name: string;
  lonDeg: number;
  /** Minutes between its pictures as drawn here. */
  everyMin: number;
  /** The registry row that says where it is. */
  layer: string;
  /** Where its pictures are on this site, in words. */
  drawnAs: string;
}

export const GEOSTATIONARY: readonly Geostationary[] = [
  { name: "GOES-West", lonDeg: -137.2, everyMin: 10, layer: "goes_west_infrared", drawnAs: "NASA’s clouds every 10 minutes" },
  { name: "GOES-East", lonDeg: -75.2, everyMin: 10, layer: "goes_east_infrared", drawnAs: "NASA’s clouds every 10 minutes" },
  { name: "Meteosat-12", lonDeg: 0, everyMin: 10, layer: "meteosat_0_infrared", drawnAs: "Meteosat’s row for Europe and Africa" },
  { name: "Meteosat-9", lonDeg: 45.5, everyMin: 15, layer: "meteosat_iodc_infrared", drawnAs: "Meteosat’s row for the Indian Ocean" },
  { name: "Himawari-9", lonDeg: 140.7, everyMin: 10, layer: "himawari_infrared", drawnAs: "NASA’s clouds every 10 minutes" },
];

export interface Look {
  /** Above the place's horizon; negative below it. */
  elevationDeg: number;
  /** From the place's straight up: 0 is a satellite overhead, seeing it straight down. */
  zenithDeg: number;
  /** Clockwise from north. */
  azimuthDeg: number;
}

/** How a geostationary satellite above ``satLonDeg`` stands in the sky of the place at ``latDeg``, ``lonDeg``. */
export function lookAt(latDeg: number, lonDeg: number, satLonDeg: number): Look {
  const lat = latDeg * DEG;
  const dLon = ((((satLonDeg - lonDeg) % 360) + 540) % 360 - 180) * DEG;
  // The arc from the place to the point under the satellite, then the elevation over the horizon.
  const cosArc = Math.cos(lat) * Math.cos(dLon);
  const sinArc = Math.sqrt(Math.max(0, 1 - cosArc * cosArc));
  const elevationDeg = Math.atan2(cosArc - EARTH_RADIUS_KM / GEO_RADIUS_KM, sinArc) / DEG;
  const azimuth = Math.atan2(Math.sin(dLon), -Math.sin(lat) * Math.cos(dLon)) / DEG;
  return { elevationDeg, zenithDeg: 90 - elevationDeg, azimuthDeg: (azimuth + 360) % 360 };
}

export type Eye = Look & { sat: Geostationary };

/** Whether a satellite sees the place well, judged on the whole degrees its line gives, so the two never disagree. */
export const wellSeen = (e: Look): boolean => Math.round(e.elevationDeg) >= WELL_SEEN_DEG;

const longitudeWords = (lon: number) => (lon === 0 ? "0°" : `${Math.abs(lon)}° ${lon < 0 ? "W" : "E"}`);
/** Above this, a direction means nothing: the satellite is overhead. */
const OVERHEAD_DEG = 89.5;

/** One satellite's line in "What is watching this place?". */
export function eyeLine(e: Eye): string {
  const where = `${e.sat.name}, above ${longitudeWords(e.sat.lonDeg)}`;
  const up = e.elevationDeg >= OVERHEAD_DEG ? "straight overhead" : `${Math.round(e.elevationDeg)}° up in the ${compassWords(e.azimuthDeg)}`;
  if (!wellSeen(e)) return `${where}: only ${up}, too slanted to use here.`;
  return `${where}: ${up}, so it sees this place ${Math.round(e.zenithDeg)}° off the vertical; every ${e.sat.everyMin} minutes in ${e.sat.drawnAs}.`;
}

/** The satellites above the place's horizon, highest first. */
export function eyesOn(latDeg: number, lonDeg: number): Eye[] {
  return GEOSTATIONARY.map((sat) => ({ sat, ...lookAt(latDeg, lonDeg, sat.lonDeg) }))
    .filter((e) => e.elevationDeg > 0)
    .sort((a, b) => b.elevationDeg - a.elevationDeg);
}
