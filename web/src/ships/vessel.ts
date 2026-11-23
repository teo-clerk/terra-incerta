// What a ship's crew broadcast about it, from Digitraffic's `/api/ais/v1/vessels/{mmsi}` (fusion phase 7, stage 2):
// its name, call sign, type, destination and draught, read strictly and cleaned (the crew types them in), and the
// words for AIS's codes.

import { cleanName } from "../globe/selection";
import { fetchJson } from "./request";

export const VESSEL_URL = (mmsi: number) => `https://meri.digitraffic.fi/api/ais/v1/vessels/${mmsi}`;

/** The arrival time the crew set: month, day, hour and minute, no year (AIS has none). */
export interface Eta {
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export interface Vessel {
  mmsi: number;
  name: string | null;
  callSign: string | null;
  imo: number | null;
  shipType: number | null;
  destination: string | null;
  draughtM: number | null;
  lengthM: number | null;
  beamM: number | null;
  eta: Eta | null;
}

const MAX_TEXT = 40;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const int = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : null);
const text = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const t = cleanName(v, MAX_TEXT);
  return t === "" ? null : t;
};

/** AIS packs the ETA as month << 16 | day << 11 | hour << 6 | minute; month 0 or day 0 means none. */
function eta(v: unknown): Eta | null {
  const n = int(v);
  if (n === null || n <= 0) return null;
  const e = { month: (n >> 16) & 0xf, day: (n >> 11) & 0x1f, hour: (n >> 6) & 0x1f, minute: n & 0x3f };
  return e.month >= 1 && e.month <= 12 && e.day >= 1 ? e : null;
}

/** A ship's length or beam from its antenna's distances to bow and stern, or to port and starboard. */
function span(a: unknown, b: unknown): number | null {
  const x = int(a);
  const y = int(b);
  return x !== null && y !== null && x > 0 && y > 0 ? x + y : null;
}

/** Reads the answer about ship `mmsi`; null if it is not one. */
export function parseVessel(json: unknown, mmsi: number): Vessel | null {
  if (!isRecord(json) || int(json.mmsi) !== mmsi) return null;
  const draught = int(json.draught);
  const imo = int(json.imo);
  const type = int(json.shipType);
  return {
    mmsi, name: text(json.name), callSign: text(json.callSign), imo: imo !== null && imo >= 1_000_000 && imo <= 9_999_999 ? imo : null,
    shipType: type !== null && type > 0 && type < 100 ? type : null, destination: text(json.destination),
    draughtM: draught !== null && draught > 0 && draught < 255 ? draught / 10 : null,
    lengthM: span(json.referencePointA, json.referencePointB), beamM: span(json.referencePointC, json.referencePointD), eta: eta(json.eta),
  };
}

const TYPES: [number, number, string][] = [
  [20, 29, "Wing-in-ground craft"], [30, 30, "Fishing vessel"], [31, 32, "Towing vessel"], [33, 33, "Dredger"], [34, 34, "Diving vessel"],
  [35, 35, "Military vessel"], [36, 36, "Sailing vessel"], [37, 37, "Pleasure craft"], [40, 49, "High-speed craft"], [50, 50, "Pilot vessel"],
  [51, 51, "Search and rescue vessel"], [52, 52, "Tug"], [53, 53, "Port tender"], [54, 54, "Anti-pollution vessel"],
  [55, 55, "Law enforcement vessel"], [58, 58, "Medical transport"], [59, 59, "Non-combatant ship"], [60, 69, "Passenger ship"],
  [70, 79, "Cargo ship"], [80, 89, "Tanker"], [90, 99, "Other ship"],
];

/** AIS's ship type in words; null when not given or not one AIS defines. */
export function shipTypeWords(code: number | null): string | null {
  if (code === null) return null;
  return TYPES.find(([from, to]) => code >= from && code <= to)?.[2] ?? null;
}

const STATUS: Readonly<Record<number, string>> = {
  0: "under way using its engine", 1: "at anchor", 2: "not under command", 3: "restricted in how it can manoeuvre",
  4: "constrained by its draught", 5: "moored", 6: "aground", 7: "fishing", 8: "under way sailing",
  11: "towing astern", 12: "pushing ahead or towing alongside", 14: "sending a distress beacon (AIS-SART, man overboard or EPIRB)",
};

/** AIS's navigational status in words, as the crew set it; null when not given or reserved. */
export const navStatusWords = (status: number | null): string | null => (status === null ? null : STATUS[status] ?? null);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number) => String(n).padStart(2, "0");

/** "14 Nov, 12:00 UTC"; the day alone when the hour or minute is AIS's "not available" (24 or 60). */
export function etaWords(e: Eta): string {
  const day = `${e.day} ${MONTHS[e.month - 1]}`;
  return e.hour < 24 && e.minute < 60 ? `${day}, ${pad(e.hour)}:${pad(e.minute)} UTC` : day;
}

/** What a ship's crew broadcast about it; null when Digitraffic does not know it (404) or answers about another. */
export async function fetchVessel(mmsi: number, signal: AbortSignal): Promise<Vessel | null> {
  const answer = await fetchJson(VESSEL_URL(mmsi), signal);
  if (answer.status === 404) return null;
  if (answer.status !== 200) throw new Error(`Digitraffic answered ${answer.status}`);
  return parseVessel(answer.json, mmsi);
}
