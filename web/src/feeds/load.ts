// Fetching one feed file the scheduled jobs publish beside the site (fusion phase 4): from this site only, without
// cookies, its envelope checked and its records checked by the family's own guard before anything is drawn.

import { dataUrl } from "../lib/data";
import { isFeedEnvelope } from "./envelope";

export interface FeedFile<R> {
  feed: string;
  trueAt: Date;
  generated: Date;
  partial: readonly string[];
  source: string;
  licence: string;
  attribution: string;
  records: R;
}

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export async function loadFeedFile<R>(feed: string, isRecords: (v: unknown) => v is R, signal: AbortSignal,
  { url = dataUrl(`feeds/${feed}.json`), fetcher = fetch }: { url?: string; fetcher?: Fetcher } = {}): Promise<FeedFile<R>> {
  const response = await fetcher(url, { signal, credentials: "omit" });
  if (!response.ok) throw new Error(`The ${feed} file answered ${response.status}.`);
  const file: unknown = await response.json();
  if (!isFeedEnvelope(file, feed) || !isRecords(file.records)) throw new Error(`The ${feed} file is not in the expected form.`);
  return {
    feed, trueAt: new Date(file.true_at), generated: new Date(file.generated), partial: file.partial,
    source: file.source, licence: file.licence, attribution: file.attribution, records: file.records,
  };
}
