import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EXIT_MS, exitTimer } from "./exit";

describe("a panel's exit: it closes once its leaving animation has played", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("closes after the exit time, and is pending until then", () => {
    const done = vi.fn();
    const t = exitTimer(EXIT_MS);
    t.start(done);
    expect(t.pending).toBe(true);
    vi.advanceTimersByTime(EXIT_MS - 1);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledTimes(1);
    expect(t.pending).toBe(false);
  });

  it("does not close when cancelled (something else opened meanwhile)", () => {
    const done = vi.fn();
    const t = exitTimer(EXIT_MS);
    t.start(done);
    t.cancel();
    vi.advanceTimersByTime(EXIT_MS * 2);
    expect(done).not.toHaveBeenCalled();
    expect(t.pending).toBe(false);
  });

  it("restarting replaces the earlier close: only the latest runs", () => {
    const first = vi.fn();
    const second = vi.fn();
    const t = exitTimer(EXIT_MS);
    t.start(first);
    vi.advanceTimersByTime(EXIT_MS / 2);
    t.start(second);
    vi.advanceTimersByTime(EXIT_MS);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("matches the stylesheet's exit duration, with a frame to spare", () => {
    expect(EXIT_MS).toBeGreaterThanOrEqual(180);
    expect(EXIT_MS).toBeLessThanOrEqual(260);
  });
});
