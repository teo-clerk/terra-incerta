// The story panel's words (fusion phase 6): where a chapter's evidence comes from, how sure it is, and how far the
// story has played. Pure, so the panel only lays them out.

import type { Confidence } from "./format";

const FEED_WORDS: Readonly<Record<string, string>> = {
  eonet: "NASA's event tracker (EONET)",
  fires: "NASA FIRMS fire detections",
  perimeters: "NIFC fire perimeters",
  launches: "Launch Library 2",
  catalogue: "CelesTrak's satellite catalogue",
  "cyclones-gdacs": "GDACS cyclone tracks",
  "cyclones-nhc": "NOAA's National Hurricane Center",
  wind: "NOAA's GFS wind forecast",
  sentinel2: "Copernicus Sentinel-2 pictures",
  elements: "CelesTrak's orbit elements",
};

const list = (items: readonly string[]) =>
  items.length <= 2 ? items.join(" and ") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

/** "From NASA's event tracker (EONET) and The day's Earth in true colour (NASA VIIRS)." */
export function sourceLine(source: readonly string[], rows: readonly { id: string; title: string }[]): string {
  const names = source.map((s) => FEED_WORDS[s] ?? rows.find((r) => r.id === s)?.title ?? s);
  return names.length ? `From ${list(names)}.` : "";
}

/** How sure a chapter is: a word, and the rest of its sentence ("Reported" "as an agency reported it, …"). */
const CONFIDENCE: Readonly<Record<Confidence, { word: string; rest: string }>> = {
  reported: { word: "Reported", rest: "as an agency reported it, not measured here." },
  measured: { word: "Measured", rest: "by a satellite's instrument." },
  estimated: { word: "Estimated", rest: "from measurements, within the limits the text gives." },
  forecast: { word: "Forecast", rest: "what is expected; it may be off." },
};

export const confidenceWords = (c: Confidence): { word: string; rest: string } => CONFIDENCE[c];

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
const spoken = (sec: number) => {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  const secs = `${s} second${s === 1 ? "" : "s"}`;
  return m > 0 ? `${m} minute${m === 1 ? "" : "s"} ${secs}` : secs;
};

/** "1:12 / 2:05", and the same for a screen reader. */
export function elapsedWords(elapsedSec: number, totalSec: number): { shown: string; spoken: string } {
  const e = Number.isFinite(elapsedSec) ? Math.max(0, elapsedSec) : 0;
  const t = Number.isFinite(totalSec) ? Math.max(0, totalSec) : 0;
  return { shown: `${clock(e)} / ${clock(t)}`, spoken: `${spoken(e)} of ${spoken(t)}` };
}
