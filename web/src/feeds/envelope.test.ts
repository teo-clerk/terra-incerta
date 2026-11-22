import { describe, expect, it } from "vitest";
import { isFeedEnvelope } from "./envelope";

const good = {
  feed: "catalogue",
  version: 1,
  generated: "2026-11-22T08:00:00Z",
  true_at: "2026-11-22T07:50:00Z",
  source: "CelesTrak GP data (celestrak.org)",
  licence: "No licence stated; CelesTrak's usage policy",
  attribution: "Orbital elements: CelesTrak",
  partial: [],
  records: { count: 0 },
};

describe("a feed file's envelope", () => {
  it("is accepted when it names the feed asked for, its times, its source, licence and credit", () => {
    expect(isFeedEnvelope(good, "catalogue")).toBe(true);
    expect(isFeedEnvelope({ ...good, partial: ["geo"] }, "catalogue")).toBe(true);
  });

  it("is refused for another feed, an unknown version, or times that are not UTC instants", () => {
    expect(isFeedEnvelope(good, "launches")).toBe(false);
    for (const version of [0, 1.5, "1", null]) expect(isFeedEnvelope({ ...good, version }, "catalogue")).toBe(false);
    for (const t of ["2026-11-22", "2026-11-22T07:50:00+01:00", "yesterday", 5]) {
      expect(isFeedEnvelope({ ...good, true_at: t }, "catalogue")).toBe(false);
      expect(isFeedEnvelope({ ...good, generated: t }, "catalogue")).toBe(false);
    }
  });

  it("is refused without a source, licence or credit in words, without records, or with odd parts", () => {
    for (const key of ["source", "licence", "attribution"]) {
      expect(isFeedEnvelope({ ...good, [key]: "" }, "catalogue")).toBe(false);
      expect(isFeedEnvelope({ ...good, [key]: "x".repeat(501) }, "catalogue")).toBe(false);
    }
    const { records: _records, ...noRecords } = good;
    expect(isFeedEnvelope(noRecords, "catalogue")).toBe(false);
    expect(isFeedEnvelope({ ...good, partial: "geo" }, "catalogue")).toBe(false);
    expect(isFeedEnvelope({ ...good, partial: [3] }, "catalogue")).toBe(false);
    for (const bad of [null, [], "catalogue", 1]) expect(isFeedEnvelope(bad, "catalogue")).toBe(false);
  });
});
