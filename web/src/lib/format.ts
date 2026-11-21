// Formatting that never overstates: dates in UTC with their age, numbers to the precision they carry.

const DAY_MS = 86_400_000;

export function utc(date: Date): string {
  return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

export function ageText(days: number): string {
  const a = Math.abs(days);
  if (a < 1 / 24) return `${Math.round(a * 1440)} min`;
  if (a < 2) return `${(a * 24).toFixed(1)} h`;
  if (a < 60) return `${a.toFixed(1)} days`;
  if (a < 730) return `${(a / 30.44).toFixed(0)} months`;
  return `${(a / 365.25).toFixed(1)} years`;
}

export function untilText(from: Date, to: Date): string {
  const minutes = Math.round((to.getTime() - from.getTime()) / 60_000);
  if (minutes < 0) return "passed";
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `in ${hours} h ${minutes % 60} min`;
  return `in ${(minutes / 1440).toFixed(1)} days`;
}

export const daysBetween = (a: Date, b: Date): number => (b.getTime() - a.getTime()) / DAY_MS;

export function fixed(value: number | null | undefined, digits = 3): string {
  return value == null || !Number.isFinite(value) ? "—" : value.toFixed(digits);
}

export function signed(value: number, digits = 3): string {
  return `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(digits)}`;
}

export function compact(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}×10⁹`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} million`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} thousand`;
  return String(Math.round(n));
}

export const ORIGIN_LABEL = { official: "Official", "own-model": "Own model", forecast: "Forecast" } as const;
export const ORIGIN_HINT = {
  official: "An agency's product as released; its accuracy is the agency's statement.",
  "own-model": "Estimated here. Its trust panel says how well it did on held-out places.",
  forecast: "A prediction made at its issue time; it can be wrong.",
} as const;

type Dated = { data_date: string | null; refresh_interval_days: number | null; live: boolean; valid_time: string | null;
  tiles: { url: string | null; temporal: "static" | "daily"; lag_days: number } };

const isoDay = (d: Date): string => d.toISOString().slice(0, 10);

/** "10 m", "375 m", "1 km", "10 km": a layer's pixel size, said the way a person would. */
export function resolutionText(metres: number): string {
  return metres < 1000 ? `${Math.round(metres)} m` : `${Number((metres / 1000).toFixed(1))} km`;
}

/** Age and staleness of a fixed-date layer on the visitor's own date: values baked in at build time would freeze.
 * A daily layer is as old as the day it shows, which follows the clock (layers/days.ts), so it is never stale. */
export function layerAge(layer: Dated, today: Date = new Date()): { ageDays: number; stale: boolean } {
  const ageDays = layer.data_date ? daysBetween(new Date(`${layer.data_date}T00:00:00Z`), today) : 0;
  const pastValid = layer.valid_time !== null && today.getTime() > new Date(layer.valid_time).getTime();
  const overdue = !layer.live && layer.tiles.temporal !== "daily" && layer.refresh_interval_days !== null && ageDays > layer.refresh_interval_days;
  return { ageDays, stale: pastValid || overdue };
}

const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** "09:05", UTC: a departures board shows one clock, and this page's is UTC. */
export const boardTime = (d: Date): string => d.toISOString().slice(11, 16);

export function boardDay(d: Date, now: Date): string {
  return isoDay(d) === isoDay(now) ? "TODAY" : `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()}`;
}

export const boardDate = (d: Date): string => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;

/** A countdown short enough for a flap cell: NOW, 45 MIN, 2H 14, 3D 2H; GONE once it has passed. */
export function boardCountdown(from: Date, to: Date): string {
  const minutes = Math.floor((to.getTime() - from.getTime()) / 60_000);
  if (to.getTime() < from.getTime() - 60_000) return "GONE";
  if (minutes < 1) return "NOW";
  if (minutes < 60) return `${minutes} MIN`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}H ${String(minutes % 60).padStart(2, "0")}`;
  return `${Math.floor(hours / 24)}D ${hours % 24}H`;
}
