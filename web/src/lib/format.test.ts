import { describe, expect, it } from "vitest";
import { ageText, formatCountdown, formatDate, formatDay, formatTime, compact, fixed, layerAge, resolutionText, signed, untilText, utc } from "./format";

const STATIC = { data_date: "2026-01-01", refresh_interval_days: 30, live: false, valid_time: null, tiles: { url: "https://t/{z}/{x}/{y}.png", temporal: "static" as const, lag_days: 1 } };
const DAILY = { ...STATIC, data_date: null, refresh_interval_days: null, tiles: { url: "https://t/{date}/{z}/{y}/{x}.jpg", temporal: "daily" as const, lag_days: 1 } };

describe("layer ages on the visitor's own day", () => {
  it("a daily layer is never stale: it shows whichever day the clock asks for", () => {
    expect(layerAge(DAILY, new Date("2026-11-13T00:30:00Z")).stale).toBe(false);
  });
  it("a fixed-date layer ages from its date and goes stale past its refresh interval", () => {
    const now = new Date("2026-03-01T00:00:00Z");
    expect(layerAge(STATIC, now)).toEqual({ ageDays: 59, stale: true });
  });
  it("pixel sizes read as a person would say them", () => {
    expect(resolutionText(10)).toBe("10 m");
    expect(resolutionText(375)).toBe("375 m");
    expect(resolutionText(1000)).toBe("1 km");
    expect(resolutionText(10000)).toBe("10 km");
    expect(resolutionText(2500)).toBe("2.5 km");
  });
});

describe("clock and date words, in sentence case", () => {
  const now = new Date("2026-11-13T12:40:00Z");
  it("times are UTC hours and minutes; the day is named only when it is not today", () => {
    expect(formatTime(new Date("2026-11-13T09:05:00Z"))).toBe("09:05");
    expect(formatDay(new Date("2026-11-13T23:59:00Z"), now)).toBe("Today");
    expect(formatDay(new Date("2026-11-14T00:10:00Z"), now)).toBe("Sat 14");
  });
  it("dates are the UTC day, the month's short name and the year", () => {
    expect(formatDate(new Date("2025-02-01T23:30:00Z"))).toBe("1 Feb 2025");
    expect(formatDate(new Date("2026-12-31T00:00:00Z"))).toBe("31 Dec 2026");
  });
  it("countdowns read as words, in minutes, hours or days, and never go negative", () => {
    expect(formatCountdown(now, new Date("2026-11-13T12:40:20Z"))).toBe("now");
    expect(formatCountdown(now, new Date("2026-11-13T13:25:00Z"))).toBe("45 min");
    expect(formatCountdown(now, new Date("2026-11-13T14:54:00Z"))).toBe("2 h 14 min");
    expect(formatCountdown(now, new Date("2026-11-16T15:00:00Z"))).toBe("3 d 2 h");
    expect(formatCountdown(now, new Date("2026-11-13T12:00:00Z"))).toBe("gone");
  });
});

describe("numbers and ages said to the precision they carry", () => {
  it("ages pick a unit that fits", () => {
    expect(ageText(0.5 / 24 / 60 * 30)).toBe("15 min");
    expect(ageText(1)).toBe("24.0 h");
    expect(ageText(-12.34)).toBe("12.3 days");
    expect(ageText(365)).toBe("12 months");
    expect(ageText(3652.5)).toBe("10.0 years");
  });
  it("countdowns in words, never negative", () => {
    const t0 = new Date("2026-11-13T12:00:00Z");
    const later = (min: number) => new Date(t0.getTime() + min * 60_000);
    expect(untilText(t0, later(-5))).toBe("passed");
    expect(untilText(t0, later(45))).toBe("in 45 min");
    expect(untilText(t0, later(150))).toBe("in 2 h 30 min");
    expect(untilText(t0, later(4320))).toBe("in 3.0 days");
  });
  it("fixed, signed, compact and UTC", () => {
    expect(fixed(null)).toBe("—");
    expect(fixed(Number.NaN)).toBe("—");
    expect(fixed(0.12345, 2)).toBe("0.12");
    expect(signed(-0.5, 1)).toBe("−0.5");
    expect(signed(0.25, 2)).toBe("+0.25");
    expect(compact(3.02e7)).toBe("30 million");
    expect(compact(2.5e6)).toBe("2.5 million");
    expect(compact(4.2e9)).toBe("4.2×10⁹");
    expect(compact(12_400)).toBe("12 thousand");
    expect(compact(7.4)).toBe("7");
    expect(utc(new Date("2026-11-13T09:05:59Z"))).toBe("2026-11-13 09:05 UTC");
  });
});
