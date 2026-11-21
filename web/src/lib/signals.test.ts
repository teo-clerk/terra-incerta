import { describe, expect, it } from "vitest";
import { anySignal, withTimeout } from "./signals";

describe("joining abort signals", () => {
  it("aborts when either signal aborts, with or without AbortSignal.any", () => {
    const a = new AbortController(), b = new AbortController();
    const both = anySignal([a.signal, b.signal]);
    expect(both.aborted).toBe(false);
    b.abort();
    expect(both.aborted).toBe(true);
    const original = AbortSignal.any;
    try {
      Object.defineProperty(AbortSignal, "any", { value: undefined, configurable: true });
      const c = new AbortController();
      const fallback = anySignal([c.signal, new AbortController().signal]);
      c.abort();
      expect(fallback.aborted).toBe(true);
      const early = new AbortController();
      early.abort();
      expect(anySignal([early.signal]).aborted).toBe(true);
    } finally {
      Object.defineProperty(AbortSignal, "any", { value: original, configurable: true });
    }
  });

  it("adds a timeout to a signal, or stands alone", () => {
    const c = new AbortController();
    const s = withTimeout(60_000, c.signal);
    c.abort();
    expect(s.aborted).toBe(true);
    expect(withTimeout(60_000).aborted).toBe(false);
  });
});
