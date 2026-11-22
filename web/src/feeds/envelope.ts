// A feed file's envelope (phase 3 of the fusion): the files the scheduled jobs publish beside the site all say which
// feed they are, when they were made, the time their records are true for, where the records come from, under what
// terms and with what credit, and which of their parts were kept from an older fetch. Written by
// src/eoatlas/feeds/envelope.py; each feed checks its own records.

export interface FeedEnvelope<R = unknown> {
  feed: string;
  version: number;
  /** When the job wrote the file (UTC). */
  generated: string;
  /** The time the records are true for (UTC): for a feed of several parts, the oldest part's. */
  true_at: string;
  source: string;
  licence: string;
  attribution: string;
  /** Parts kept from an older fetch because the newest failed (e.g. one CelesTrak group). */
  partial: string[];
  records: R;
}

/** Credits and terms are sentences, not documents. */
const MAX_TEXT = 500;
const INSTANT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/;

const isInstant = (v: unknown): v is string => typeof v === "string" && INSTANT.test(v) && Number.isFinite(Date.parse(v));
const isText = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= MAX_TEXT;

export function isFeedEnvelope(value: unknown, feed: string): value is FeedEnvelope {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const e = value as Record<string, unknown>;
  return e.feed === feed
    && typeof e.version === "number" && Number.isInteger(e.version) && e.version >= 1
    && isInstant(e.generated) && isInstant(e.true_at)
    && isText(e.source) && isText(e.licence) && isText(e.attribution)
    && Array.isArray(e.partial) && e.partial.every((p) => typeof p === "string")
    && "records" in e && e.records !== undefined;
}
