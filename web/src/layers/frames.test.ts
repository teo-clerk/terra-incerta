import { describe, expect, it } from "vitest";
import { frameAt, frameSpan, frameToken, frameWords, type FrameRule } from "./frames";

const at = (hhmm: string, day = "2026-11-22") => Date.parse(`${day}T${hhmm}:00Z`);
const INFRARED: FrameRule = { stepMinutes: 10, lagMinutes: 60, maxAgeMinutes: 180 };

describe("the frame shown at the clock's time", () => {
  it("is the newest whole step at or before the clock", () => {
    expect(frameAt(INFRARED, at("12:07"), at("14:30"))).toBe(at("12:00"));
    expect(frameAt(INFRARED, at("12:10"), at("14:30"))).toBe(at("12:10"));
  });
  it("is never newer than the source can have published (now less its lag)", () => {
    expect(frameAt(INFRARED, at("13:47"), at("14:30"))).toBe(at("13:30"));
    expect(frameAt(INFRARED, at("14:30"), at("14:30"))).toBe(at("13:30"));
  });
  it("counts steps from midnight UTC, whatever their length", () => {
    expect(frameAt({ ...INFRARED, stepMinutes: 15 }, at("13:14"), at("20:00"))).toBe(at("13:00"));
    expect(frameAt({ ...INFRARED, stepMinutes: 30 }, at("00:29"), at("20:00"))).toBe(at("00:00"));
  });
  it("steps back over frames known to be missing", () => {
    const missing = new Set([at("12:00"), at("11:50")]);
    expect(frameAt(INFRARED, at("12:05"), at("14:30"), missing)).toBe(at("11:40"));
  });
  it("shows nothing when the frame it could show is older than the age limit at the clock's time", () => {
    expect(frameAt(INFRARED, at("20:00"), at("14:30"))).toBeNull();
    expect(frameAt(INFRARED, at("16:30"), at("14:30"))).toBe(at("13:30"));
    const allMissing = new Set(Array.from({ length: 19 }, (_, i) => at("12:00") - i * 600_000));
    expect(frameAt(INFRARED, at("12:00"), at("14:30"), allMissing)).toBeNull();
  });
  it("shows nothing for a clock or a rule it cannot read", () => {
    expect(frameAt(INFRARED, Number.NaN, at("14:30"))).toBeNull();
    expect(frameAt({ ...INFRARED, stepMinutes: 0 }, at("12:00"), at("14:30"))).toBeNull();
  });
});

describe("a frame in a url and in words", () => {
  it("is written as an ISO time to the second, in UTC", () => {
    expect(frameToken(at("13:00"))).toBe("2026-11-22T13:00:00Z");
  });
  it("says how far before the clock the frame is", () => {
    expect(frameWords(at("13:00"), at("13:00"))).toBe("Frame of 13:00 UTC, at the clock's time");
    expect(frameWords(at("13:00"), at("13:07"))).toBe("Frame of 13:00 UTC, 7 min before the clock");
    expect(frameWords(at("12:20"), at("13:40"))).toBe("Frame of 12:20 UTC, 1 h 20 min before the clock");
    expect(frameWords(at("11:00"), at("13:00"))).toBe("Frame of 11:00 UTC, 2 h before the clock");
  });
  it("gives the date when the frame is from another day than the clock", () => {
    expect(frameWords(at("23:50", "2026-11-21"), at("00:20"))).toBe("Frame of 23:50 UTC on 21 Nov 2026, 30 min before the clock");
  });
  it("names the missing frame it stepped over", () => {
    expect(frameWords(at("19:20"), at("19:35"), at("19:30"))).toBe("Frame of 19:20 UTC, 15 min before the clock (no frame at 19:30)");
  });
});

describe("until when a frame layer has a picture", () => {
  const CLOUDS: FrameRule = { stepMinutes: 10, lagMinutes: 60, maxAgeMinutes: 180 };
  const NOW = Date.parse("2026-11-22T16:47:00Z");

  it("is its newest publishable frame plus the age a frame may stand for, and is open backwards", () => {
    // Published by 15:47, so the newest frame is 15:40; it stands for the clock until 18:40.
    const span = frameSpan("Clouds every 10 minutes", CLOUDS, NOW)!;
    expect(span.toMs).toBe(Date.parse("2026-11-22T18:40:00Z"));
    expect(span.fromMs).toBe(Number.NEGATIVE_INFINITY);
    expect(span.label).toBe("the frames of “Clouds every 10 minutes”");
    expect(span.covers).toBe("times up to 18:40 UTC, 22 Nov 2026");
  });

  it("agrees with the frame rule: a frame up to its end, none after it", () => {
    const span = frameSpan("x", CLOUDS, NOW)!;
    expect(frameAt(CLOUDS, span.toMs, NOW)).not.toBeNull();
    expect(frameAt(CLOUDS, span.toMs + 60_000, NOW)).toBeNull();
  });

  it("has none for a rule without a step, as frameAt has no frame for one, rather than throwing while the globe draws", () => {
    expect(frameSpan("x", { ...CLOUDS, stepMinutes: 0 }, NOW)).toBeNull();
    expect(frameSpan("x", CLOUDS, Number.NaN)).toBeNull();
  });
});
