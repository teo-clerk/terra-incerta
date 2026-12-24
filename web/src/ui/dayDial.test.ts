import { describe, expect, it } from "vitest";
import { advance, dialAngle, keyStep, litTicks, minuteOfDay, pointerAngle, setMinute, turnBy, turned, within, type Turn } from "./dayDial";

const at = (iso: string) => new Date(`${iso}Z`);

describe("the day's dial", () => {
  it("puts midnight at the top and noon at the bottom, one turn to the day", () => {
    expect(dialAngle(at("2026-12-24T00:00:00"))).toBe(0);
    expect(dialAngle(at("2026-12-24T06:00:00"))).toBe(90);
    expect(dialAngle(at("2026-12-24T12:00:00"))).toBe(180);
    expect(minuteOfDay(at("2026-12-24T23:59:59"))).toBe(1439);
  });

  it("reads a pointer's place as an angle clockwise from the top", () => {
    expect(pointerAngle(0, -10)).toBe(0);
    expect(pointerAngle(10, 0)).toBe(90);
    expect(pointerAngle(0, 10)).toBe(180);
    expect(pointerAngle(-10, 0)).toBe(270);
  });

  it("takes the short way round between two angles, through the top as well", () => {
    expect(turnBy(10, 40)).toBe(30);
    expect(turnBy(350, 20)).toBe(30);
    expect(turnBy(20, 350)).toBe(-30);
  });

  it("turns through midnight into the next day, and back into the one before", () => {
    expect(turned(at("2026-12-24T23:00:00"), 30).toISOString()).toBe("2026-12-25T01:00:00.000Z");
    expect(turned(at("2026-12-24T01:00:00"), -30).toISOString()).toBe("2026-12-23T23:00:00.000Z");
    expect(turned(at("2026-12-24T01:00:00"), 720).toISOString()).toBe("2026-12-26T01:00:00.000Z");
  });

  it("rests on whole five minutes while it is dragged", () => {
    expect(turned(at("2026-12-24T10:02:31"), 1).toISOString()).toBe("2026-12-24T10:05:00.000Z");
  });

  it("sets a time pressed on the ring in the same day", () => {
    expect(setMinute(at("2026-12-24T23:32:10"), 90).toISOString()).toBe("2026-12-24T06:00:00.000Z");
    // The last sliver before the top is still today, not the next midnight.
    expect(setMinute(at("2026-12-24T10:00:00"), 359.9).toISOString()).toBe("2026-12-24T23:55:00.000Z");
  });

  it("stays inside the span the clock can show", () => {
    const span = { start: at("2026-12-20T00:00:00"), stop: at("2026-12-26T00:00:00") };
    expect(within(at("2026-12-28T00:00:00"), span)).toEqual(span.stop);
    expect(within(at("2026-12-01T00:00:00"), span)).toEqual(span.start);
    expect(within(at("2026-12-24T10:00:00"), span)).toEqual(at("2026-12-24T10:00:00"));
    expect(within(at("2030-01-01T00:00:00"), null)).toEqual(at("2030-01-01T00:00:00"));
  });

  it("answers the keyboard as a slider does, and leaves other keys alone", () => {
    const now = at("2026-12-24T10:02:00");
    const press = (key: string) => keyStep(key, now)?.toISOString().slice(11, 16) ?? null;
    expect(press("ArrowRight")).toBe("10:03");
    expect(press("ArrowUp")).toBe("10:03");
    expect(press("ArrowLeft")).toBe("10:01");
    expect(press("ArrowDown")).toBe("10:01");
    expect(press("PageUp")).toBe("11:02");
    expect(press("PageDown")).toBe("09:02");
    expect(press("Home")).toBe("00:00");
    expect(press("End")).toBe("23:59");
    expect(press("Escape")).toBeNull();
    expect(press("a")).toBeNull();
  });

  describe("a drag", () => {
    const start: Turn = { from: at("2026-12-24T12:00:00"), degrees: 0, last: 350 };

    it("adds up the pointer's turns, through the top", () => {
      expect(advance(advance(start, 20, null), 40, null)).toEqual({ ...start, degrees: 50, last: 40 });
    });

    it("does not jump when the pointer crosses the centre, where it has no angle", () => {
      const across = advance(advance(start, null, null), 170, null);
      expect(across).toEqual({ ...start, degrees: 0, last: 170 });
      expect(advance(across, 180, null).degrees).toBe(10);
    });

    it("does not wind up past the ends of the clock's span, so turning back answers at once", () => {
      // Three hours to the end: 45 degrees.
      const span = { start: at("2026-12-20T00:00:00"), stop: at("2026-12-24T15:00:00") };
      const past = advance(start, 110, span);
      expect(past.degrees).toBe(45);
      expect(advance(past, 95, span).degrees).toBe(30);
    });
  });

  it("lights the ring's marks up to the time", () => {
    expect(litTicks(at("2026-12-24T00:00:00"), 48)).toBe(1);
    expect(litTicks(at("2026-12-24T12:00:00"), 48)).toBe(25);
    expect(litTicks(at("2026-12-24T23:59:00"), 48)).toBe(48);
  });
});
