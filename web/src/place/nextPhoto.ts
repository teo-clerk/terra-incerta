// The answer a point's card opens with: which satellite images this place next, and when, in one plain sentence. The
// full list, each pass's reason and the age of the orbit data stay below it. It is a forecast and is worded as one
// ("should"), never as something seen (R5).

import type { Departure } from "../fieldguide/departures";
import { formatCountdown, formatDay, formatTime } from "../lib/format";

export interface NextPhoto { lead: string; detail: string | null }

/** Beyond this the globe's clock is not the visitor's now, and "in 2 h" would mislead. */
const CLOCK_IS_NOW_MS = 30 * 60_000;

type Kind = "camera" | "radar" | "air";

function kindOf(d: Departure): Kind {
  if (d.instrument.endsWith(", radar")) return "radar";
  return d.instrument.endsWith(", atmosphere") ? "air" : "camera";
}

const NEXT: Record<Kind, (who: string) => string> = {
  camera: (who) => `should photograph ${who} next`,
  radar: (who) => `should scan ${who} next, by radar`,
  air: (who) => `should measure the air over ${who} next`,
};
const DOING: Record<Kind, (who: string) => string> = {
  camera: (who) => `should be photographing ${who}`,
  radar: (who) => `should be scanning ${who} by radar`,
  air: (who) => `should be measuring the air over ${who}`,
};
const CAVEAT: Record<Kind, string> = {
  camera: "Clouds can still hide the ground.",
  radar: "Radar sees at night and through cloud.",
  air: "It measures gases, not a picture of the ground.",
};

/** The visitor's own wall clock ("13:42"), or null where it reads the same as UTC. */
export function localTime(at: Date): string | null {
  const text = `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
  return text === formatTime(at) ? null : text;
}

type Input = {
  rows: readonly Departure[];
  /** The globe's clock, which the rows were computed for. */
  now: Date;
  /** The real time. */
  real: Date;
  mine: boolean;
  local?: (at: Date) => string | null;
};

export function nextPhoto({ rows, now, real, mine, local = localTime }: Input): NextPhoto {
  const who = mine ? "you" : "this place";
  const clockIsNow = Math.abs(now.getTime() - real.getTime()) <= CLOCK_IS_NOW_MS;
  const during = rows.find((r) => r.status === "IMAGING NOW");
  if (during) {
    const kind = kindOf(during);
    return { lead: `${during.name} ${DOING[kind](who)} ${clockIsNow ? "right now" : "at the time on the clock"}.`, detail: CAVEAT[kind] };
  }
  const d = rows.find((r) => r.at && r.at.getTime() > now.getTime());
  if (!d?.at) {
    const cancelled = rows.some((r) => r.status === "CANCELLED");
    if (!rows.length || (cancelled && !rows.some((r) => r.status === "NO PASS 72H"))) {
      return { lead: "No forecast: there is no orbit data fresh enough to say who passes next.", detail: null };
    }
    return { lead: `None of these satellites should image ${who} in the next 72 hours.`, detail: null };
  }
  const kind = kindOf(d);
  // No-break spaces: a line never ends between a number and its unit.
  const until = formatCountdown(now, d.at).replaceAll(" ", "\u00a0");
  const when = until === "now" ? "within a minute" : `in ${until}`;
  const yours = local(d.at);
  const at = `${formatDay(d.at, now)}, ${formatTime(d.at)} UTC${yours ? ` (${yours} your time)` : ""}.`;
  const caveat = d.status === "MAY MISS" ? "It passes at the very edge of its view, so it might just miss." : CAVEAT[kind];
  return { lead: `${d.name} ${NEXT[kind](who)}, ${when}${clockIsNow ? "" : " from the time on the clock"}.`, detail: `${at} ${caveat}` };
}
