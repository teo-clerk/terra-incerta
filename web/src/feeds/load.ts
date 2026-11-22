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

/** The answer as JSON, read in pieces and refused past ``maxBytes`` (as decoded: a gzipped answer is counted unzipped). */
async function readCapped(response: Response, feed: string, maxBytes: number): Promise<unknown> {
  const tooLarge = () => new Error(`The ${feed} file is larger than ${Math.round(maxBytes / 1024)} kB.`);
  if (!response.body) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > maxBytes) throw tooLarge();
    return JSON.parse(text);
  }
  const reader = response.body.getReader();
  const pieces: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw tooLarge();
    }
    pieces.push(value);
  }
  const whole = new Uint8Array(total);
  let at = 0;
  for (const p of pieces) { whole.set(p, at); at += p.byteLength; }
  return JSON.parse(new TextDecoder().decode(whole));
}

export async function loadFeedFile<R>(feed: string, isRecords: (v: unknown) => v is R, signal: AbortSignal,
  { url = dataUrl(`feeds/${feed}.json`), fetcher = fetch, maxBytes }: { url?: string; fetcher?: Fetcher; maxBytes?: number } = {}): Promise<FeedFile<R>> {
  if (maxBytes !== undefined && !(maxBytes > 0)) throw new Error(`A cap of ${maxBytes} bytes for the ${feed} file is not a size.`);
  const response = await fetcher(url, { signal, credentials: "omit" });
  if (!response.ok) throw new Error(`The ${feed} file answered ${response.status}.`);
  const file: unknown = maxBytes === undefined ? await response.json() : await readCapped(response, feed, maxBytes);
  if (!isFeedEnvelope(file, feed) || !isRecords(file.records)) throw new Error(`The ${feed} file is not in the expected form.`);
  return {
    feed, trueAt: new Date(file.true_at), generated: new Date(file.generated), partial: file.partial,
    source: file.source, licence: file.licence, attribution: file.attribution, records: file.records,
  };
}
