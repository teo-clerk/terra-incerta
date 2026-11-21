// NASA EONET, the Earth Observatory Natural Event Tracker: storms, fires, icebergs and eruptions, each with the
// reports that place it (a storm's or an iceberg's track) and the agencies that reported it.
//
// "Open" in EONET does not mean happening now: thousands of fire incidents stay open for years. So the page asks for
// storms, fires and ice reported in the last RECENT_DAYS, and separately for the eruptions the Smithsonian Global
// Volcanism Program lists as ongoing (whose one report is the day the eruption began).

import { isObject, lonLat, magnitudeOf, MAX_EVENTS, MAX_REPORTS, MAX_SOURCES, own, sourceOf, timeOf, titleOf } from "./guards";
import { EVENT_ID, type EarthEvent, type EventKind, type EventSource, type Report } from "./types";

export const RECENT_DAYS = 20;
const EONET_EVENTS = "https://eonet.gsfc.nasa.gov/api/v3/events";
export const EONET_RECENT_URL = `${EONET_EVENTS}?status=open&days=${RECENT_DAYS}&category=severeStorms,wildfires,seaLakeIce`;
export const EONET_ERUPTIONS_URL = `${EONET_EVENTS}?status=open&category=volcanoes`;

const KIND: Record<string, EventKind> = { severeStorms: "storm", wildfires: "fire", seaLakeIce: "ice", volcanoes: "volcano" };

/** EONET's source ids, said in words (https://eonet.gsfc.nasa.gov/api/v3/sources); an unknown id is shown as is. */
const SOURCE_NAMES: Record<string, string> = {
  JTWC: "Joint Typhoon Warning Center",
  NOAA_NHC: "NOAA National Hurricane Center",
  NOAA_CPC: "NOAA Climate Prediction Center",
  NATICE: "US National Ice Center",
  BYU_ICE: "BYU Antarctic Iceberg Tracking",
  SIVolcano: "Smithsonian Global Volcanism Program",
  AVO: "Alaska Volcano Observatory",
  IRWIN: "IRWIN, the US wildland fire incident register",
  InciWeb: "InciWeb, US wildfire incidents",
  CALFIRE: "CAL FIRE",
  BCWILDFIRE: "BC Wildfire Service",
  ABFIRE: "Alberta Wildfire",
  MBFIRE: "Manitoba Wildfire Service",
  EO: "NASA Earth Observatory",
  CEMS: "Copernicus Emergency Management Service",
  GDACS: "Global Disaster Alert and Coordination System",
  ReliefWeb: "ReliefWeb",
  IDC: "International Charter Space and Major Disasters",
  NASA_DISP: "NASA Disasters Program",
  PDC: "Pacific Disaster Center",
};

function report(g: unknown): Report | null {
  if (!isObject(g) || g.type !== "Point" || !Array.isArray(g.coordinates)) return null;
  const at = timeOf(g.date);
  const where = lonLat(g.coordinates[0], g.coordinates[1]);
  if (at === null || !where) return null;
  return { at, ...where, magnitude: magnitudeOf(g.magnitudeValue, g.magnitudeUnit) };
}

function sources(v: unknown): EventSource[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, MAX_SOURCES).flatMap((s) => {
    if (!isObject(s) || typeof s.id !== "string") return [];
    const made = sourceOf(own(SOURCE_NAMES, s.id) ?? s.id, s.url);
    return made ? [made] : [];
  });
}

function event(v: unknown): EarthEvent | null {
  if (!isObject(v) || typeof v.id !== "string" || !Array.isArray(v.categories) || !Array.isArray(v.geometry)) return null;
  const id = `eonet-${v.id}`;
  const kind = isObject(v.categories[0]) ? own(KIND, v.categories[0].id) : undefined;
  const title = titleOf(v.title);
  if (!EVENT_ID.test(id) || !kind || !title) return null;
  const reports = v.geometry.slice(-MAX_REPORTS).map(report).filter((r): r is Report => r !== null).sort((a, b) => a.at - b.at);
  if (!reports.length) return null;
  return { id, feed: "EONET", kind, title, reports, sources: sources(v.sources), depthKm: null, tsunami: false };
}

/** The events in an EONET v3 response; throws only if the body is not an event list at all. */
export function parseEonet(body: unknown): EarthEvent[] {
  if (!isObject(body) || !Array.isArray(body.events)) throw new Error("EONET did not send an event list");
  return body.events.slice(0, MAX_EVENTS).map(event).filter((e): e is EarthEvent => e !== null);
}
