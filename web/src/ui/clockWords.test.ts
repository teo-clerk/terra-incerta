import { describe, expect, it } from "vitest";
import { outOfRange, pillWords, relation, shortSpan } from "./clockWords";

const NOW = new Date("2026-11-22T14:02:30Z");
const at = (iso: string) => new Date(iso);

describe("relation: where the clock stands against the real time, in the popover", () => {
  it("is live within two minutes either way", () => {
    expect(relation(at("2026-11-22T14:03:40Z"), NOW)).toEqual({ live: true, text: "Live" });
    expect(relation(at("2026-11-22T14:01:00Z"), NOW)).toEqual({ live: true, text: "Live" });
  });

  it("says how far ahead or behind, in hours and minutes or days and hours", () => {
    expect(relation(at("2026-11-22T16:20:30Z"), NOW)).toEqual({ live: false, text: "2 h 18 min from now" });
    expect(relation(at("2026-11-19T12:00:00Z"), NOW)).toEqual({ live: false, text: "3 d 2 h ago" });
  });
});

describe("shortSpan: one unit, for the pill", () => {
  it.each([
    [5 * 60_000, "5 min"],
    [59 * 60_000, "59 min"],
    [60 * 60_000, "1 h"],
    [47 * 3_600_000, "47 h"],
    [48 * 3_600_000, "2 d"],
    [3.9 * 86_400_000, "3 d"],
  ])("%d ms is %s", (ms, text) => {
    expect(shortSpan(ms)).toBe(text);
  });
});

describe("pillWords: the clock's pill says the time, and the day and how far off only once it is away from now", () => {
  it("near now: the time in UTC, and Live", () => {
    expect(pillWords(at("2026-11-22T14:03:00Z"), NOW)).toEqual({ live: true, time: "14:03 UTC", date: null, rel: "Live" });
  });

  it("later the same day: the time and how far ahead", () => {
    expect(pillWords(at("2026-11-22T16:40:00Z"), NOW)).toEqual({ live: false, time: "16:40 UTC", date: null, rel: "in 2 h" });
  });

  it("another day: the date too, and how long ago", () => {
    expect(pillWords(at("2026-11-19T09:15:00Z"), NOW)).toEqual({ live: false, time: "09:15 UTC", date: "19 Nov", rel: "3 d ago" });
  });

  it("another year: the year as well", () => {
    expect(pillWords(at("2025-12-30T09:15:00Z"), NOW).date).toBe("30 Dec 2025");
  });

  it("a minute's drift past midnight still names the day", () => {
    expect(pillWords(at("2026-11-23T00:00:30Z"), at("2026-11-22T23:59:30Z"))).toEqual({ live: true, time: "00:00 UTC", date: "23 Nov", rel: "Live" });
  });
});

describe("outOfRange: a sentence when the clock is where the orbit data cannot place the satellites", () => {
  const end = at("2026-11-29T00:00:00Z");
  const start = at("2026-11-15T00:00:00Z");

  it("says nothing inside the orbit data's reach, or when nothing draws a footprint", () => {
    expect(outOfRange(NOW, end, start)).toBeNull();
    expect(outOfRange(NOW, null, null)).toBeNull();
  });

  it("past the end: the data is too old", () => {
    expect(outOfRange(at("2026-11-30T00:00:00Z"), end, start)).toBe(
      "From 29 Nov the orbit data is too old to say where every satellite images, so some strips are not drawn.");
  });

  it("before the start: the moment is too long before the data was issued", () => {
    expect(outOfRange(at("2026-11-10T00:00:00Z"), end, start)).toBe(
      "Before 15 Nov is too long before the orbit data was issued to say where every satellite imaged, so some strips are not drawn.");
  });
});
