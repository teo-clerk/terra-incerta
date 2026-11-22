import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeLaunches, isLaunchRecords, launchShownAt, padsOf, relativeWords, statusOf, whenWords, type LaunchRecord } from "./launch";

const file = JSON.parse(readFileSync(new URL("../../public/data/feeds/launches.json", import.meta.url), "utf8")) as { records: unknown };
const record = (over: Partial<LaunchRecord> = {}): LaunchRecord => ({
  id: "a", name: "Falcon 9 Block 5 | NROL-136", net: "2026-11-22T12:23:56Z", precision: "SEC",
  window: ["2026-11-22T12:16:00Z", "2026-11-22T12:46:00Z"], status: "Go", status_text: "Go for Launch", probability: 90,
  provider: "SpaceX", rocket: "Falcon 9", mission: "NROL-136", mission_type: "Government/Top Secret", mission_text: "Fifteenth batch.",
  orbit: "Low Earth Orbit", pad: "Space Launch Complex 4E", site: "Vandenberg SFB, CA, USA", country: "US", lat: 34.632, lon: -120.611,
  webcast: "https://www.youtube.com/watch?v=a", info: null, fail_reason: null, upcoming: true, ...over,
});
const H = 3_600_000;

describe("reading the launches file", () => {
  it("accepts the committed sample", () => {
    expect(isLaunchRecords(file.records)).toBe(true);
    expect(decodeLaunches(file.records as LaunchRecord[]).length).toBeGreaterThan(20);
  });

  it("refuses a link that is not https, a place off the Earth and an unknown status", () => {
    expect(isLaunchRecords([record({ webcast: "javascript:alert(1)" })])).toBe(false);
    expect(isLaunchRecords([record(), record()])).toBe(false); // ids are unique within a file
    expect(isLaunchRecords([record({ window: ["2026-11-23T10:00:00Z", "2026-11-23T09:00:00Z"] })])).toBe(false);
    expect(isLaunchRecords([record({ webcast: "https://user:pw@example.org/" })])).toBe(false);
    expect(isLaunchRecords([record({ info: "https://" })])).toBe(false);
    expect(isLaunchRecords([record({ info: "http://example.org/" })])).toBe(false);
    expect(isLaunchRecords([record({ lat: 95 })])).toBe(false);
    expect(isLaunchRecords([record({ status: "Exploded" as LaunchRecord["status"] })])).toBe(false);
    expect(isLaunchRecords([record({ net: "soon" })])).toBe(false);
    expect(isLaunchRecords({})).toBe(false);
  });

  it("puts launches from one pad on one mark, soonest first", () => {
    const pads = padsOf(decodeLaunches([record({ id: "b", net: "2026-11-25T00:00:00Z" }), record(), record({ id: "c", lat: 28.5, lon: -80.6 })]));
    expect(pads.map((p) => p.launches.map((l) => l.id))).toEqual([["a", "b"], ["c"]]);
  });
});

describe("when a launch is, as precisely as it is known", () => {
  const at = (precision: LaunchRecord["precision"]) => whenWords(decodeLaunches([record({ precision })])[0]);
  it.each([
    ["SEC", "22 Nov 2026, 12:23:56 UTC"],
    ["MIN", "22 Nov 2026, 12:23 UTC"],
    ["HR", "22 Nov 2026, about 12:00 UTC (to the hour)"],
    ["DAY", "22 Nov 2026 (the day only)"],
    ["M", "sometime in November 2026"],
    ["Q4", "sometime in the fourth quarter of 2026"],
    ["H2", "sometime in the second half of 2026"],
    ["Y", "sometime in 2026"],
    [null, "not before 22 Nov 2026, 12:23 UTC"],
  ] as const)("%s: %s", (precision, words) => expect(at(precision)).toBe(words));

  it("counts down to it, or says how long ago it was", () => {
    const l = decodeLaunches([record()])[0];
    expect(relativeWords(l, l.netMs - 3 * H - 20 * 60_000)).toBe("in 3 h 20 min");
    expect(relativeWords(l, l.netMs + 2 * 24 * H)).toBe("2.0 days ago");
    // A month's precision has no countdown to the minute.
    expect(relativeWords(decodeLaunches([record({ precision: "M" })])[0], l.netMs - 3 * H)).toBeNull();
  });
});

describe("a launch's status in words, never colour alone", () => {
  it.each([
    ["Go", "Go for launch", "go"], ["TBC", "Date to be confirmed", "muted"], ["TBD", "Date not yet set", "muted"],
    ["Success", "Launched", "go"], ["Failure", "Failed", "cancel"], ["Partial Failure", "Partly failed", "cancel"],
    ["Hold", "On hold", "muted"], ["In Flight", "In flight", "go"], ["Unknown", "Status unknown", "muted"],
  ] as const)("%s", (status, word, tone) => expect(statusOf(decodeLaunches([record({ status })])[0])).toEqual({ word, tone }));
});

describe("which launches the globe draws at the clock's time", () => {
  const l = decodeLaunches([record()])[0];
  it("from a day before the clock to two weeks after it", () => {
    expect(launchShownAt(l, l.netMs - 13 * 24 * H)).toBe(true);
    expect(launchShownAt(l, l.netMs - 15 * 24 * H)).toBe(false);
    expect(launchShownAt(l, l.netMs + 23 * H)).toBe(true);
    expect(launchShownAt(l, l.netMs + 25 * H)).toBe(false);
  });
});
