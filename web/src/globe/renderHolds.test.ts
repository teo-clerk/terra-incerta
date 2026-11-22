import { describe, expect, it } from "vitest";
import { ASLEEP, TAIL_FRAMES, TAIL_MS, drew, held, wantsFrame, woken } from "./renderHolds";

describe("when the globe draws", () => {
  it("asleep, it wants no frame", () => {
    expect(wantsFrame(ASLEEP, 0)).toBe(false);
    expect(wantsFrame(ASLEEP, 1e9)).toBe(false);
  });

  it("a wake keeps it drawing until both its time and its frames have passed", () => {
    const awake = woken(ASLEEP, 1000);
    expect(awake.until).toBe(1000 + TAIL_MS);
    expect(awake.framesLeft).toBe(TAIL_FRAMES);
    // Time passed but frames not drawn (a slow renderer): still drawing.
    expect(wantsFrame(awake, 1000 + TAIL_MS + 1)).toBe(true);
    // Frames drawn but time not passed (a fast renderer): still drawing.
    let fast = awake;
    for (let i = 0; i < TAIL_FRAMES; i++) fast = drew(fast);
    expect(fast.framesLeft).toBe(0);
    expect(wantsFrame(fast, 1000 + TAIL_MS - 1)).toBe(true);
    expect(wantsFrame(fast, 1000 + TAIL_MS)).toBe(false);
  });

  it("a second wake extends the tail and never shortens it", () => {
    const first = woken(ASLEEP, 1000, 5000, 20);
    const second = woken(first, 2000);
    expect(second.until).toBe(6000);
    expect(second.framesLeft).toBe(20);
    expect(woken(first, 9000).until).toBe(9000 + TAIL_MS);
  });

  it("a hold keeps it drawing until its owner lets go; holds are kept by owner, not counted", () => {
    const one = held(ASLEEP, "look", true);
    expect(wantsFrame(one, 1e9)).toBe(true);
    const twice = held(one, "look", true);
    expect(twice).toBe(one);
    expect(wantsFrame(held(twice, "look", false), 1e9)).toBe(false);
    const both = held(one, "flight", true);
    expect(wantsFrame(held(both, "look", false), 1e9)).toBe(true);
    expect(one.holds.has("flight")).toBe(false);
  });

  it("drawing a frame asleep changes nothing", () => {
    expect(drew(ASLEEP)).toBe(ASLEEP);
  });
});
