// The departures board's rows: when each satellite next images a place, in the vocabulary of a departures board.
// A forecast is never written as an observation: rows are SCHEDULED, and a satellite whose orbit data is too old
// to place it is CANCELLED with the reason, exactly as a footprint is withdrawn on the globe (R3, R5).

import type { ErrorModel, SatelliteRecord } from "../lib/types";
import { elementAgeDays, gate, nextPasses, swathInterval, type GroundPoint, type Tracked } from "../satellites/orbit";

export const PASS_HORIZON_H = 72;
const OVERHEAD_WINDOW_MS = 90_000;
const DAY_MS = 86_400_000;

export type Status = "IMAGING NOW" | "SCHEDULED" | "MAY MISS" | "CANCELLED" | "NO PASS 72H" | "RETIRED" | "TESTING";
export type Tone = "go" | "normal" | "warn" | "cancel" | "muted";

export interface Departure {
  key: string;
  /** Upper case, for the split-flap tiles. */
  satellite: string;
  /** As written in prose: "Sentinel-6A", "Terra". */
  name: string;
  instrument: string;
  daylightOnly: boolean;
  at: Date | null;
  status: Status;
  tone: Tone;
  /** Plain-language reason, for the row's details and for screen readers. */
  why: string;
  /** The same reason in a few words, for the board's remarks column. */
  remark: string;
  /** For a timed row, what it is when nothing is overhead: SCHEDULED or MAY MISS. */
  planned?: Status;
}

const TONE: Record<Status, Tone> = {
  "IMAGING NOW": "go", SCHEDULED: "normal", "MAY MISS": "warn", CANCELLED: "cancel",
  "NO PASS 72H": "muted", RETIRED: "muted", TESTING: "muted",
};

/** Each status as the page shows it, in sentence case. The code (``Status``) stays what the code compares. */
export const STATUS_TEXT: Readonly<Record<Status, string>> = {
  "IMAGING NOW": "Imaging now", SCHEDULED: "Scheduled", "MAY MISS": "May miss", CANCELLED: "Cancelled",
  "NO PASS 72H": "No pass in 72 h", RETIRED: "Retired", TESTING: "Testing",
};

const SEES_WORD: Record<SatelliteRecord["swath"]["sees"], string> = { optical: "OPTICAL", radar: "RADAR", atmosphere: "ATMOS.", altimetry: "ALTIM." };
const SEES_TEXT: Record<SatelliteRecord["swath"]["sees"], string> = { optical: "optical", radar: "radar", atmosphere: "atmosphere", altimetry: "altimeter" };

/** The instrument's own name, as the fleet file states it: "MSI", "C-SAR", "Poseidon-4". */
const instrumentName = (record: SatelliteRecord): string => record.swath.instrument.split(/[\s(]/)[0];

/** "MSI OPTICAL", "C-SAR RADAR", "TROPOMI ATMOS.": the instrument and what it measures, for the split-flap tiles. */
export function instrumentLabel(record: SatelliteRecord): string {
  return `${instrumentName(record).toUpperCase()} ${SEES_WORD[record.swath.sees]}`;
}

/** "MSI, optical", "C-SAR, radar", "Poseidon-4, altimeter": the same in sentence case, keeping the name's capitals. */
export function instrumentText(record: SatelliteRecord): string {
  return `${instrumentName(record)}, ${SEES_TEXT[record.swath.sees]}`;
}

const displayName = (r: SatelliteRecord) => r.name.replace(" Michael Freilich", "");

function row(r: SatelliteRecord, status: Status, at: Date | null, why: string, remark: string): Departure {
  const base = { key: `${r.norad}`, satellite: displayName(r).toUpperCase(), name: displayName(r), instrument: instrumentLabel(r), daylightOnly: r.swath.daylight_only };
  return { ...base, at, status, tone: TONE[status], why, remark, ...(at ? { planned: status } : {}) };
}

/** A pass within the overhead window is happening now. Derived from the clock on every render, so the board
 * says IMAGING NOW while it is true, not only when the rows happened to be computed. */
export function withLiveStatus(rows: Departure[], now: Date): Departure[] {
  return rows.map((d) => {
    if (!d.at || !d.planned) return d;
    const status: Status = Math.abs(d.at.getTime() - now.getTime()) < OVERHEAD_WINDOW_MS ? "IMAGING NOW" : d.planned;
    return status === d.status ? d : { ...d, status, tone: TONE[status] };
  });
}

/** The next time after ``from`` at which any satellite's orbit data enters or leaves its age limit (R3): the
 * board must be recomputed then, or a satellite would stay scheduled after its data expired. */
export function nextGateChange(sats: Tracked[], from: Date): number {
  const t0 = from.getTime();
  const edges = sats.filter((t) => t.record.draws_footprint).flatMap((t) => {
    const span = t.record.age_limit_days * DAY_MS;
    return [t.epoch.getTime() - span, t.epoch.getTime() + span];
  });
  return Math.min(Number.POSITIVE_INFINITY, ...edges.filter((ms) => ms > t0));
}

function imagesPlaces(r: SatelliteRecord): boolean {
  return r.swath.kind !== "track" && swathInterval(r, 700) !== null;
}

/** Every row for one place, soonest first; then cancelled, then nothing in range, then not in service. */
export function departures(sats: Tracked[], point: GroundPoint, now: Date, errorModel: ErrorModel | null): Departure[] {
  const placeable = sats.filter((t) => imagesPlaces(t.record));
  const flying = placeable.filter((t) => t.record.draws_footprint);
  const fresh = flying.filter((t) => gate(t, now).draw);
  const passes = nextPasses(fresh, point, now, PASS_HORIZON_H, errorModel);
  const scheduled = passes.map((p) => {
    const t = fresh.find((x) => x.record.norad === p.norad)!;
    const age = Math.abs(p.ageDays).toFixed(1);
    const status: Status = p.edgeUncertain ? "MAY MISS" : "SCHEDULED";
    const why = p.edgeUncertain
      ? "The place is closer to the swath edge than the predicted orbit error: the image may just miss it."
      : `Forecast from orbit data ${age} days old at the time of the pass.`;
    return row(t.record, status, p.start, why, p.edgeUncertain ? "Near the swath edge" : `Orbit data ${age} d old`);
  });
  const withPass = new Set(passes.map((p) => p.norad));
  const cancelled = flying.filter((t) => !gate(t, now).draw).map((t) => {
    const age = Math.abs(elementAgeDays(t, now)).toFixed(1), limit = t.record.age_limit_days.toFixed(1);
    return row(t.record, "CANCELLED", null,
      `Orbit data ${age} days old, beyond the ${limit}-day limit: its position would be wrong by more than a tenth of a swath.`,
      `Orbit data ${age} d old, limit ${limit} d`);
  });
  const none = fresh.filter((t) => !withPass.has(t.record.norad)).map((t) => {
    const daylight = t.record.swath.daylight_only;
    return row(t.record, "NO PASS 72H", null,
      daylight ? "No daylight pass over this place in the next 72 hours." : "No pass over this place in the next 72 hours.",
      daylight ? "No daylight pass in 72 h" : "No pass in 72 h");
  });
  const idle = placeable.filter((t) => !t.record.draws_footprint).map((t) => {
    const ended = t.record.status === "ended";
    return row(t.record, ended ? "RETIRED" : "TESTING", null,
      t.record.note || (ended ? "Operations ended." : "Commissioning: not yet imaging operationally."),
      ended ? "Operations ended" : "Commissioning, not imaging yet");
  });
  return withLiveStatus([...scheduled, ...cancelled, ...none, ...idle], now);
}

/** The orbit-data epoch the forecast was issued from: the oldest among the satellites it uses (R5). */
export function issuedFrom(sats: Tracked[]): Date | null {
  const epochs = sats.filter((t) => t.record.draws_footprint).map((t) => t.epoch.getTime());
  return epochs.length ? new Date(Math.min(...epochs)) : null;
}
