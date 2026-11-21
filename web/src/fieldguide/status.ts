// What a satellite is doing right now, in one word for the list and one sentence for its card. An optical camera
// over the night side is flying but not imaging; a satellite whose orbit data is too old is not drawn at all (R3).

import type { SatelliteRecord } from "../lib/types";
import { gate, MIN_SUN_ELEVATION_DEG, subPoint, type Tracked } from "../satellites/orbit";
import { solarElevationDeg } from "../satellites/sun";

export type SatelliteWord = "IMAGING" | "NIGHT SIDE" | "RETIRED" | "TESTING" | "TRACK ONLY" | "WITHDRAWN" | "NO DATA";
export type SatelliteTone = "go" | "normal" | "muted" | "cancel";

/** Each status as the page shows it, in sentence case. The code (``SatelliteWord``) stays what the code compares. */
export const SATELLITE_WORD_TEXT: Readonly<Record<SatelliteWord, string>> = {
  IMAGING: "Imaging", "NIGHT SIDE": "Night side", RETIRED: "Retired", TESTING: "Testing",
  "TRACK ONLY": "Track only", WITHDRAWN: "Withdrawn", "NO DATA": "No data",
};

export interface SatelliteStatus {
  word: SatelliteWord;
  tone: SatelliteTone;
  sentence: string;
}

const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

export function satelliteStatus(t: Tracked | null, r: SatelliteRecord, at: Date): SatelliteStatus {
  if (r.status === "ended") return { word: "RETIRED", tone: "muted", sentence: sentence(r.note || "Operations ended") };
  if (r.status === "commissioning") {
    return { word: "TESTING", tone: "muted", sentence: sentence(r.note || "Commissioning: switched on and being checked, not imaging operationally yet") };
  }
  if (!t) return { word: "NO DATA", tone: "cancel", sentence: "No orbit data was published for it in this update, so it is listed but not drawn." };
  const g = gate(t, at);
  if (!g.draw) return { word: "WITHDRAWN", tone: "cancel", sentence: `Not drawn: its ${g.reason}.` };
  if (r.swath.kind === "track") {
    return { word: "TRACK ONLY", tone: "normal", sentence: "Measuring straight down along its track; it has no image strip to draw." };
  }
  if (r.swath.daylight_only) {
    const p = subPoint(t, at);
    if (p && solarElevationDeg(at, p.lat, p.lon) < MIN_SUN_ELEVATION_DEG) {
      return { word: "NIGHT SIDE", tone: "normal", sentence: "Over the night side: an optical instrument needs sunlight, so it sees nothing until it crosses into day." };
    }
    return { word: "IMAGING", tone: "go", sentence: "Over the sunlit side, imaging the strip beneath it." };
  }
  return { word: "IMAGING", tone: "go", sentence: "Imaging the strip beside it: a radar works day and night, through cloud." };
}
