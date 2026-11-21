import { describe, expect, it, vi } from "vitest";
import { whenLoaded } from "./swap";

/** A stand-in for the globe's tile-load event: listeners get the number of tiles still queued. */
function progress() {
  const listeners = new Set<(queued: number) => void>();
  return {
    tileLoadProgressEvent: { addEventListener: (f: (queued: number) => void) => { listeners.add(f); return () => listeners.delete(f); } },
    emit: (queued: number) => { for (const f of [...listeners]) f(queued); },
    listening: () => listeners.size,
  };
}

describe("waiting for a new layer's tiles before dropping the old one", () => {
  it("settles once the queue empties after new tiles were queued, not on an empty queue before", () => {
    vi.useFakeTimers();
    const globe = progress(), settle = vi.fn();
    whenLoaded(globe, settle, 10_000);
    globe.emit(0); // what was loading before
    expect(settle).not.toHaveBeenCalled();
    globe.emit(12);
    globe.emit(0);
    expect(settle).toHaveBeenCalledTimes(1);
    globe.emit(3);
    globe.emit(0);
    expect(settle).toHaveBeenCalledTimes(1);
    expect(globe.listening()).toBe(0);
    vi.useRealTimers();
  });

  it("settles after the timeout when tiles are slow, and never after being cancelled", () => {
    vi.useFakeTimers();
    const slow = progress(), settle = vi.fn();
    whenLoaded(slow, settle, 10_000);
    vi.advanceTimersByTime(10_000);
    expect(settle).toHaveBeenCalledTimes(1);
    const cancelled = progress(), never = vi.fn();
    const cancel = whenLoaded(cancelled, never, 10_000);
    cancel();
    cancelled.emit(5);
    cancelled.emit(0);
    vi.advanceTimersByTime(20_000);
    expect(never).not.toHaveBeenCalled();
    expect(cancelled.listening()).toBe(0);
    vi.useRealTimers();
  });
});
