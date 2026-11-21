// The origin of a layer or a section in a word and a shape (doc 00 §4): never colour alone.

import { ORIGIN_HINT, ORIGIN_LABEL } from "../lib/format";
import type { Origin } from "../lib/types";

/** Only https links from the registry are rendered as links. */
export function safeHref(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

export function OriginBadge({ origin }: { origin: Origin }) {
  return <span className={`badge badge-${origin}`} title={ORIGIN_HINT[origin]}>{ORIGIN_LABEL[origin]}</span>;
}
