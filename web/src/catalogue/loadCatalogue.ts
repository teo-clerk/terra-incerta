// The catalogue's code that the landing page never loads: imported the first time a class is switched on (or a link
// names a catalogue object), with its file. The file is checked whole, then decoded a slice a task so the page keeps
// answering through Starlink's eleven thousand objects.

import type { CesiumWidget } from "@cesium/engine";
import { isFeedEnvelope } from "../feeds/envelope";
import { dataUrl } from "../lib/data";
import { decodeObjects, isCatalogueRecords, type CatalogueObject, type FeedName } from "./decode";
import { addCatalogue, type CatalogueLayer } from "./layer";

export interface LoadedFeed {
  feed: FeedName;
  trueAt: Date;
  generated: Date;
  partial: readonly string[];
  attribution: string;
  objects: readonly CatalogueObject[];
  /** Objects whose elements SGP4 could not set up, left out. */
  unusable: number;
}

const SLICE = 1_000;
const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Fetches and decodes one catalogue file; the curated satellites (``fleet``) are left out, drawn once, as curated. */
export async function loadFeed(feed: FeedName, fleet: ReadonlySet<number>, signal: AbortSignal): Promise<LoadedFeed> {
  const response = await fetch(dataUrl(`feeds/${feed}.json`), { signal, credentials: "omit" });
  if (!response.ok) throw new Error(`The ${feed} file answered ${response.status}.`);
  const file: unknown = await response.json();
  if (!isFeedEnvelope(file, feed) || !isCatalogueRecords(file.records)) throw new Error(`The ${feed} file is not in the expected form.`);
  const records = file.records;
  const objects: CatalogueObject[] = [];
  let unusable = 0;
  for (let from = 0; from < records.count; from += SLICE) {
    await nextTask();
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    for (const o of decodeObjects(records, feed, from, from + SLICE)) {
      if (fleet.has(o.norad)) continue;
      if (o.satrec) objects.push(o);
      else unusable++;
    }
  }
  return {
    feed, trueAt: new Date(file.true_at), generated: new Date(file.generated), partial: file.partial,
    attribution: file.attribution, objects, unusable,
  };
}

export function drawFeed(viewer: CesiumWidget, loaded: LoadedFeed): CatalogueLayer {
  return addCatalogue(viewer, loaded.objects, loaded.feed);
}
