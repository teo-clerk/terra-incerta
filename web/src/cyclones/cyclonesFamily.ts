// The cyclones' code that the landing page never loads (fusion phase 4, stages 4 and 5): imported the first time the
// Events drawer opens with cyclone forecasts on, a storm's card opens, or a link names a cyclone. Each source's file
// stands alone: one that fails leaves the other's cyclones drawn and says which is missing.

import { loadFeedFile, type FeedFile } from "../feeds/load";
import { decodeCyclones, isCycloneRecords, preferNhc, type Cyclone, type CycloneRecord, type CycloneSource } from "./cyclone";

export { addCyclones, type CycloneLayer } from "./cycloneLayer";
export { CycloneCard } from "./CycloneCard";
export { CycloneList, type CycloneLoad } from "./CycloneList";
export { CycloneSection } from "./CycloneSection";

const FEEDS: readonly { source: CycloneSource; feed: string }[] = [
  { source: "NHC", feed: "cyclones-nhc" },
  { source: "GDACS", feed: "cyclones-gdacs" },
];

export interface LoadedCyclones {
  files: Partial<Record<CycloneSource, FeedFile<CycloneRecord[]>>>;
  cyclones: Cyclone[];
  missing: string[];
}

export async function loadCyclones(signal: AbortSignal): Promise<LoadedCyclones> {
  const answers = await Promise.allSettled(FEEDS.map((f) => loadFeedFile(f.feed, isCycloneRecords, signal)));
  if (signal.aborted) throw new DOMException("aborted", "AbortError");
  const files: LoadedCyclones["files"] = {};
  const missing: string[] = [];
  const cyclones: Cyclone[] = [];
  const seen = new Set<string>();
  answers.forEach((a, i) => {
    const { source } = FEEDS[i];
    if (a.status === "rejected") { missing.push(source); return; }
    files[source] = a.value;
    // Each file's ids are unique (isCycloneRecords); across the two, the first file's (NHC's) record keeps an id.
    const fresh = a.value.records.filter((r) => !seen.has(r.id));
    for (const r of fresh) seen.add(r.id);
    cyclones.push(...decodeCyclones(fresh, source));
  });
  if (missing.length === FEEDS.length) {
    const first = answers[0];
    throw first.status === "rejected" && first.reason instanceof Error ? first.reason : new Error("no cyclone file loaded");
  }
  return { files, cyclones: preferNhc(cyclones), missing };
}
