import { describe, expect, it } from "vitest";
import { FUTURE_SLACK_MS, KEEP_SILENT_MS, mergeReports, parseLocations, shipKind, TRAIL_FIXES, type ShipReport } from "./ais";

const T = Date.parse("2026-11-23T10:00:00Z");

type Props = Record<string, unknown>;
function feature(mmsi: number, props: Props = {}, coordinates: unknown = [24.9, 60.1]) {
  return {
    mmsi, type: "Feature", geometry: { type: "Point", coordinates },
    properties: { mmsi, sog: 11.4, cog: 92.3, navStat: 0, rot: 0, posAcc: true, raim: false, heading: 91, timestamp: 12,
      timestampExternal: T - 60_000, ...props },
  };
}
const answer = (features: unknown[], updated = "2026-11-23T10:00:05Z") => ({ type: "FeatureCollection", dataUpdatedTime: updated, features });

describe("parseLocations", () => {
  it("reads a ship's report", () => {
    const { updatedMs, reports, skipped } = parseLocations(answer([feature(230999001)]));
    expect(updatedMs).toBe(Date.parse("2026-11-23T10:00:05Z"));
    expect(skipped).toBe(0);
    expect(reports).toEqual([{
      mmsi: 230999001, kind: "vessel", atMs: T - 60_000, lat: 60.1, lon: 24.9, speedKn: 11.4, courseDeg: 92.3,
      headingDeg: 91, status: 0, accuracy: "high", source: "receiver",
    }]);
  });

  it("reads AIS's 'not available' values as unknown, not as numbers", () => {
    const [r] = parseLocations(answer([feature(230999002, { sog: 102.3, cog: 360, heading: 511, navStat: 15, posAcc: false, timestamp: 60 })])).reports;
    expect(r).toMatchObject({ speedKn: null, courseDeg: null, headingDeg: null, status: null, accuracy: "low", source: "receiver" });
  });

  it("does not believe a ship's speed of 102.2 knots (AIS's 'that or more') or over 60 knots", () => {
    const { reports } = parseLocations(answer([
      feature(230999003, { sog: 102.2, navStat: 5 }), feature(230999004, { sog: 90.3 }), feature(230999005, { sog: 59.9 }),
    ]));
    expect(reports.map((r) => r.speedKn)).toEqual([null, null, 59.9]);
  });

  it("reads a search-and-rescue aircraft's speed in whole knots, up to 1022", () => {
    const { reports } = parseLocations(answer([feature(111265582, { sog: 184 }), feature(111265585, { sog: 1023 })]));
    expect(reports.map((r) => [r.kind, r.speedKn])).toEqual([["sar-aircraft", 184], ["sar-aircraft", null]]);
  });

  it("says where a position came from when it is not the ship's positioning receiver", () => {
    const sources = parseLocations(answer([61, 62, 63, 59].map((s, i) => feature(230999010 + i, { timestamp: s })))).reports.map((r) => r.source);
    expect(sources).toEqual(["manual", "dead-reckoning", "inoperative", "receiver"]);
  });

  it("skips a record it cannot place or name, and counts it, keeping the rest", () => {
    const { reports, skipped } = parseLocations(answer([
      feature(230999020),
      feature(23099902), // eight digits
      feature(230999021, {}, [181, 91]), // AIS's "no position"
      feature(230999022, {}, ["24", 60]),
      feature(230999023, { timestampExternal: "soon" }),
      { type: "Feature" },
      null,
    ]));
    expect(reports.map((r) => r.mmsi)).toEqual([230999020]);
    expect(skipped).toBe(6);
  });

  it("keeps the newest of two reports of one ship", () => {
    const { reports } = parseLocations(answer([feature(230999030, { timestampExternal: T - 5_000 }), feature(230999030, { timestampExternal: T - 1_000 })]));
    expect(reports).toHaveLength(1);
    expect(reports[0].atMs).toBe(T - 1_000);
  });

  it("refuses an answer that is not Digitraffic's feature collection", () => {
    expect(() => parseLocations(null)).toThrow(/not a list of ships/);
    expect(() => parseLocations({ type: "FeatureCollection", features: [] })).toThrow(/time/);
    expect(() => parseLocations({ type: "Feature", dataUpdatedTime: "2026-11-23T10:00:00Z", features: [] })).toThrow(/not a list of ships/);
    expect(() => parseLocations(answer(Array.from({ length: 20_001 }, () => null)))).toThrow(/too many/);
  });
});

describe("shipKind", () => {
  it("knows search-and-rescue aircraft by their MMSI", () => {
    expect(shipKind(111265582)).toBe("sar-aircraft");
    expect(shipKind(230999001)).toBe("vessel");
  });
});

const report = (mmsi: number, atMs: number, lat = 60, lon = 25): ShipReport => ({
  mmsi, kind: "vessel", atMs, lat, lon, speedKn: 10, courseDeg: 90, headingDeg: 90, status: 0, accuracy: "high", source: "receiver",
});

describe("mergeReports", () => {
  it("adds a ship's new report to its fixes, in time order, without changing the fleet it was given", () => {
    const first = mergeReports(new Map(), [report(1, T - 120_000)], T);
    const second = mergeReports(first, [report(1, T - 60_000, 60.01), report(2, T - 30_000)], T);
    expect(first.get(1)!.fixes).toHaveLength(1);
    expect(second.get(1)!.fixes.map((f) => f.atMs)).toEqual([T - 120_000, T - 60_000]);
    expect(second.get(1)!.last.lat).toBe(60.01);
    expect(second.get(2)!.fixes).toHaveLength(1);
  });

  it("ignores a report it already has or one older than the newest", () => {
    const fleet = mergeReports(new Map(), [report(1, T - 60_000)], T);
    const again = mergeReports(fleet, [report(1, T - 60_000), report(1, T - 90_000)], T);
    expect(again.get(1)!.fixes).toHaveLength(1);
  });

  it("does not keep a ship silent for longer than it is drawn", () => {
    const fleet = mergeReports(new Map(), [report(1, T - KEEP_SILENT_MS - 1), report(2, T - KEEP_SILENT_MS)], T);
    expect([...fleet.keys()]).toEqual([2]);
    // And one that falls silent is let go at a later merge.
    expect([...mergeReports(fleet, [], T + 1).keys()]).toEqual([]);
  });

  it("skips a report dated in the future, so it cannot freeze the ship until then", () => {
    const fleet = mergeReports(new Map(), [report(1, T - 60_000), report(2, T + FUTURE_SLACK_MS + 1)], T);
    const next = mergeReports(fleet, [report(1, T + 86_400_000), report(1, T - 30_000)], T);
    expect([...next.keys()]).toEqual([1]);
    expect(next.get(1)!.last.atMs).toBe(T - 30_000);
    // Within the slack it is taken: clocks differ by a little.
    expect(mergeReports(new Map(), [report(3, T + FUTURE_SLACK_MS)], T).has(3)).toBe(true);
  });

  it("keeps a trail of at most so many fixes", () => {
    const reports = Array.from({ length: TRAIL_FIXES + 5 }, (_, i) => report(1, T - (TRAIL_FIXES + 5 - i) * 1000));
    const fleet = reports.reduce((f, r) => mergeReports(f, [r], T), new Map() as ReturnType<typeof mergeReports>);
    const fixes = fleet.get(1)!.fixes;
    expect(fixes).toHaveLength(TRAIL_FIXES);
    expect(fixes.at(-1)!.atMs).toBe(T - 1000);
  });
});
