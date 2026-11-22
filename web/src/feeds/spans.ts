// The span of time each family has data for (fusion phase 4): registered by the families that are on, so the clock's
// popover can say which of them have nothing at the thumb's time, rather than leaving the globe silently empty.

export interface FamilySpan {
  /** In a sentence: "fire detections". */
  label: string;
  fromMs: number;
  toMs: number;
  /** What the family's file covers, in words: "the 24 hours to 22 Nov 12:00 UTC". */
  covers: string;
}

export const emptyAt = (spans: readonly FamilySpan[], atMs: number): FamilySpan[] =>
  spans.filter((s) => atMs < s.fromMs || atMs > s.toMs);

export function emptySentence(empty: readonly FamilySpan[]): string | null {
  if (empty.length === 0) return null;
  return `Nothing at this time from ${empty.map((s) => `${s.label}, which cover ${s.covers}`).join(", or ")}.`;
}
