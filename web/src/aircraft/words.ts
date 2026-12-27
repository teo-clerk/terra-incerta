// An aircraft's words (fusion phase 7, stage 4): what its own report said when the scan heard it, in a reader's
// units as well as the aviator's, and how far it has flown since: a still picture is where it was, not where it is.

import { agoWords, isSameDay } from "../feeds/state";
import { formatDate, formatTime } from "../lib/format";
import type { Plane, PlaneSource } from "./file";

const FT_M = 0.3048;
const KT_KMH = 1.852;
/** Under this, the distance flown since is inside the picture's own blur at globe scale: not worth a sentence. */
const MIN_SINCE_KM = 10;
const pad3 = (deg: number) => String(Math.round(deg) % 360).padStart(3, "0");
const grouped = (n: number) => n.toLocaleString("en-GB");

export const planeTitle = (p: Pick<Plane, "callsign" | "id">): string => p.callsign ?? `Aircraft ${p.id.replace("~", "").toUpperCase()}`;

/** Where it was heard and how long ago, with the day once it is not today's (UTC). */
export function planeLead(p: Pick<Plane, "atMs" | "altFt" | "gsKt" | "track">, now: Date): string {
  const at = new Date(p.atMs);
  const day = isSameDay(at, now) ? "" : `on ${formatDate(at)} `;
  const moving = [p.gsKt !== null ? `${p.gsKt} knots` : null, p.track !== null ? `heading ${pad3(p.track)}°` : null].filter(Boolean);
  const how = [`${grouped(p.altFt)} ft`, ...moving].join(", ");
  return `Heard ${day}at ${formatTime(at)} UTC at ${how}. That was ${agoWords(at, now)}.`;
}

/** Feet as reported, and metres to tens, or to hundreds from 1,000 m (a pressure altitude says no more). */
export function altitudeWords(ft: number): string {
  const m = ft * FT_M;
  const step = Math.abs(m) >= 1000 ? 100 : 10;
  return `${grouped(ft)} ft (${grouped(Math.round(m / step) * step + 0)} m)`;
}
export const speedWords = (kt: number): string => `${kt} knots (${grouped(Math.round(kt * KT_KMH))} km/h)`;
export const trackWords = (deg: number): string => `${pad3(deg)}°`;

const SOURCE: Record<PlaneSource, string> = {
  adsb: "Its own report, by ADS-B, from its own satellite navigation.",
  mlat: "Worked out by receivers on the ground from when each heard it (multilateration): not its own report, and less sure.",
  tisb: "Relayed from a radar on the ground (TIS-B): not its own report.",
  other: "From a source adsb.lol does not name.",
};
export const sourceWords = (s: PlaneSource): string => SOURCE[s];

export function sinceWords(gsKt: number | null, ageMs: number): string | null {
  if (gsKt === null || ageMs <= 0) return null;
  const km = (gsKt * KT_KMH * ageMs) / 3_600_000;
  return km < MIN_SINCE_KM ? null : `At that speed it would have flown about ${grouped(Math.round(km / 10) * 10)} km since.`;
}
