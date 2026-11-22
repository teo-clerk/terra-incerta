import { describe, expect, it } from "vitest";
import { dayShown, dayWords, isoDay, shiftDay, shownAt, shownDate, shownWords, tileUrlFor } from "./days";

const DAILY = { data_date: null, tiles: { url: "https://t/{date}/{z}/{y}/{x}.jpg", temporal: "daily" as const, lag_days: 2 } };
const STATIC = { data_date: "2021-12-31", tiles: { url: "https://t/{z}/{x}/{y}.png", temporal: "static" as const, lag_days: 1 } };
const NOW = new Date("2026-11-13T20:00:00Z");

describe("the day a layer shows follows the clock", () => {
  it("shows the clock's day when it has been published", () => {
    expect(dayShown(DAILY, "2026-11-05", NOW)).toEqual({ day: "2026-11-05", latest: false });
  });
  it("holds at the latest published day when the clock is ahead of it, and says so", () => {
    expect(dayShown(DAILY, "2026-11-13", NOW)).toEqual({ day: "2026-11-11", latest: true });
    expect(dayShown(DAILY, "2026-12-01", NOW)).toEqual({ day: "2026-11-11", latest: true });
  });
  it("judges the latest day on UTC midnights, and a zero-lag layer reaches today", () => {
    const zero = { ...DAILY, tiles: { ...DAILY.tiles, lag_days: 0 } };
    expect(dayShown(DAILY, "2026-11-13", new Date("2026-11-13T00:00:00Z"))).toEqual({ day: "2026-11-11", latest: true });
    expect(dayShown(DAILY, "2026-11-12", new Date("2026-11-13T23:59:59Z"))).toEqual({ day: "2026-11-11", latest: true });
    expect(dayShown(zero, "2026-11-13", NOW)).toEqual({ day: "2026-11-13", latest: false });
  });
  it("a fixed-date layer shows its own date whatever the clock", () => {
    expect(dayShown(STATIC, "2026-11-05", NOW)).toEqual({ day: "2021-12-31", latest: false });
  });
  it("fills the date into the tile URL; a fixed URL is unchanged", () => {
    expect(tileUrlFor(DAILY, "2026-11-05")).toBe("https://t/2026-11-05/{z}/{y}/{x}.jpg");
    expect(tileUrlFor(STATIC, "2026-11-05")).toBe("https://t/{z}/{x}/{y}.png");
  });
});

describe("day arithmetic and words", () => {
  it("steps whole UTC days across month ends", () => {
    expect(shiftDay("2026-11-30", 1)).toBe("2026-12-01");
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
    expect(isoDay(new Date("2026-11-13T23:59:59Z"))).toBe("2026-11-13");
  });
  it("says the day, and why it is not the clock's", () => {
    expect(dayWords({ day: "2026-11-11", latest: true })).toBe("11 Nov 2026 · latest published");
    expect(dayWords({ day: "2026-11-05", latest: false })).toBe("5 Nov 2026");
  });
});

describe("a layer of frames every few minutes", () => {
  const FRAMES = { data_date: null, tiles: { url: "https://t/{time}/{z}/{y}/{x}.png", temporal: "subdaily" as const, lag_days: 1,
    step_minutes: 10, lag_minutes: 60, max_age_minutes: 180 } };
  const at = (hhmm: string) => Date.parse(`2026-11-22T${hhmm}:00Z`);
  const NOW_MS = at("14:30");

  it("shows the frame its rule picks at the clock's time, as the url's {time}", () => {
    const shown = shownAt(FRAMES, "2026-11-22", at("12:07"), NOW_MS);
    expect(shown).toEqual({ day: "2026-11-22T12:00:00Z", latest: false, frame: { ms: at("12:00"), atMs: at("12:07"), skipped: null } });
    expect(tileUrlFor(FRAMES, shown.day)).toBe("https://t/2026-11-22T12:00:00Z/{z}/{y}/{x}.png");
  });
  it("is the latest published frame when the clock is ahead of what the source can have published", () => {
    const shown = shownAt(FRAMES, "2026-11-22", at("14:20"), NOW_MS);
    expect(shown.day).toBe("2026-11-22T13:30:00Z");
    expect(shown.latest).toBe(true);
  });
  it("names the newest frame it stepped over as missing", () => {
    const shown = shownAt(FRAMES, "2026-11-22", at("12:07"), NOW_MS, new Set([at("12:00")]));
    expect(shown.frame).toEqual({ ms: at("11:50"), atMs: at("12:07"), skipped: at("12:00") });
  });
  it("shows nothing when no frame is recent enough, and says so", () => {
    const shown = shownAt(FRAMES, "2026-11-22", at("20:00"), NOW_MS);
    expect(shown.day).toBe("");
    expect(shown.frame?.ms).toBeNull();
    expect(shownWords(shown)).toBe("No frame recent enough for the clock's time");
  });
  it("words a frame against the clock, and a day as before", () => {
    expect(shownWords(shownAt(FRAMES, "2026-11-22", at("12:07"), NOW_MS))).toBe("Frame of 12:00 UTC, 7 min before the clock");
    expect(shownWords(shownAt(FRAMES, "2026-11-22", at("14:20"), NOW_MS))).toBe("Frame of 13:30 UTC, 50 min before the clock · latest published");
    expect(shownWords(shownAt(FRAMES, "2026-11-22", at("12:07"), NOW_MS, new Set([at("12:00")])))).toBe(
      "Frame of 11:50 UTC, 17 min before the clock (no frame at 12:00)");
    expect(shownWords({ day: "2026-11-05", latest: false })).toBe("5 Nov 2026");
  });
  it("dates a frame to the minute and a day to the day", () => {
    expect(shownDate(shownAt(FRAMES, "2026-11-22", at("12:07"), NOW_MS))).toBe("12:00 UTC, 22 Nov 2026");
    expect(shownDate({ day: "2026-11-05", latest: false })).toBe("5 Nov 2026");
  });
  it("leaves daily and fixed layers as they were", () => {
    expect(shownAt(DAILY, "2026-11-05", at("12:00"), NOW.getTime())).toEqual(dayShown(DAILY, "2026-11-05", NOW));
    expect(shownAt(STATIC, "2026-11-05", at("12:00"), NOW.getTime())).toEqual({ day: "2021-12-31", latest: false });
  });
});
