// Where an event is at the clock's time. A storm or an iceberg moves between its reports; anything else stays put.
// Between two reports the position is a straight line in latitude and longitude, which over six hours of a storm's
// track is well inside the reports' own uncertainty.

import type { EarthEvent, Report } from "./types";

const EARTH_RADIUS_KM = 6371;
const RAD = Math.PI / 180;

/** The longitude difference the short way round: crossing 180° is a step of a few degrees, not 358. */
const lonStep = (from: number, to: number): number => ((to - from + 540) % 360) - 180;
const wrapLon = (lon: number): number => ((lon + 540) % 360) - 180;

export function positionAt(reports: readonly Report[], at: number): { lat: number; lon: number } {
  const first = reports[0], last = reports[reports.length - 1];
  if (at <= first.at) return { lat: first.lat, lon: first.lon };
  if (at >= last.at) return { lat: last.lat, lon: last.lon };
  const i = reports.findIndex((p) => p.at > at);
  const a = reports[i - 1], b = reports[i];
  const f = (at - a.at) / (b.at - a.at);
  const lon = a.lon + lonStep(a.lon, b.lon) * f;
  return { lat: a.lat + (b.lat - a.lat) * f, lon: Math.abs(lon) === 180 ? lon : wrapLon(lon) };
}

export function greatCircleKm(a: Report, b: Report): number {
  const dLat = (b.lat - a.lat) * RAD, dLon = lonStep(a.lon, b.lon) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The length of the track: the sum of its legs, report to report. */
export function driftKm(reports: readonly Report[]): number {
  return reports.slice(1).reduce((sum, p, i) => sum + greatCircleKm(reports[i], p), 0);
}

/** An event is on the globe once the clock reaches its first report (play the week back and watch the quakes
 * arrive), and it stays after its last one: the feeds list it as still open. */
export const appearsBy = (event: Pick<EarthEvent, "reports">, at: number): boolean => at >= event.reports[0].at;

export const latestReport = (event: Pick<EarthEvent, "reports">): Report => event.reports[event.reports.length - 1];
