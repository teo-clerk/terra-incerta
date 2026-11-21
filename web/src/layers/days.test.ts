import { describe, expect, it } from "vitest";
import { dayShown, dayWords, isoDay, shiftDay, tileUrlFor } from "./days";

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
    expect(dayWords({ day: "2026-11-11", latest: true })).toBe("11 NOV 2026 · latest published");
    expect(dayWords({ day: "2026-11-05", latest: false })).toBe("5 NOV 2026");
  });
});
