// The interference map's words (fusion phase 7, stage 4): what was measured first (aircraft heard, how many reported
// low navigation accuracy, in one scan at one time), then the band by gpsjam.org's rule, then the reading as suspected
// interference, which the card gives second and never as fact.

import { formatDate, formatTime } from "../lib/format";
import type { Band, GnssCell, GnssRecords } from "./file";

const BAND_NAME: Record<Band, string> = { low: "Low", medium: "Medium", high: "High" };
const BAND_RULE: Record<Band, string> = {
  low: "under 2 % is low",
  medium: "2 to 10 % is medium",
  high: "over 10 % is high",
};

/** A pointy hexagon's area: (3√3 / 2) × edge². */
export const cellAreaKm2 = (edgeKm: number): number => (3 * Math.sqrt(3) / 2) * edgeKm * edgeKm;
export const roughArea = (km2: number): string => `${(Math.round(km2 / 100) * 100).toLocaleString("en-GB")} km²`;
const stamp = (iso: string): string => `${formatTime(new Date(iso))} UTC, ${formatDate(new Date(iso))}`;

export const cellTitle = ({ aircraft, degraded }: Pick<GnssCell, "aircraft" | "degraded">): string =>
  `${degraded} of ${aircraft} aircraft reported low accuracy`;

export function cellLead(cell: Pick<GnssCell, "aircraft" | "degraded" | "level" | "percent">, scan: Pick<GnssRecords["scan"], "from" | "edge_km">): string {
  const heard = cell.aircraft === 1 ? "1 aircraft was" : `${cell.aircraft} aircraft were`;
  const them = cell.aircraft === 1 ? "it" : `${cell.degraded} of them`;
  const reported = cell.degraded === 0 ? "none reported" : cell.aircraft === 1 ? "it reported" : `${them} reported`;
  return `In one scan at ${stamp(scan.from)}, ${heard} heard in this cell of about ${roughArea(cellAreaKm2(scan.edge_km))}; ${reported} low navigation accuracy.`;
}

export const bandWords = (level: Band, percent: number): string =>
  `${BAND_NAME[level]}: ${percent.toLocaleString("en-GB", { maximumFractionDigits: 1 })} % after one aircraft is discounted (${BAND_RULE[level]} in gpsjam.org's bands).`;

export function scanLine(scan: Pick<GnssRecords["scan"], "circles" | "circles_asked">): string {
  const n = scan.circles.length;
  return n >= scan.circles_asked ? `All ${n} circles answered.` : `${n} of ${scan.circles_asked} circles answered: the rest of Europe was not scanned.`;
}

/** What low navigation accuracy is, in a reader's words: the three ways an aircraft reports it. */
export const LOW_ACCURACY =
  "Low accuracy means the aircraft's own report said its position could be 0.2 nautical miles (370 m) or more off " +
  "(integrity, NIC, under 7), or uncertain by 93 m or more (accuracy, NACp, under 8), or that it had lost GPS.";

/** The reading, second: what such a pattern usually means, and why it is not proof. */
export const READING =
  "Several aircraft in one place reporting this at once is the pattern GPS jamming or spoofing nearby leaves, as " +
  "gpsjam.org reads it. It is not proof: an aircraft's own equipment can report low values too, and one scan is one moment.";
