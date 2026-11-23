import { describe, expect, it } from "vitest";
import { KEEP_SILENT_MS, type Ship, type ShipReport } from "./ais";
import { shipMarkAt, shipsSpan } from "./marks";

const T = Date.parse("2026-11-23T10:00:00Z");
const last = (over: Partial<ShipReport> = {}): ShipReport => ({
  mmsi: 230999001, kind: "vessel", atMs: T, lat: 60, lon: 25, speedKn: 12, courseDeg: 80, headingDeg: 85, status: 0,
  accuracy: "high", source: "receiver", ...over,
});
const ship = (over: Partial<ShipReport> = {}, fixes = [{ atMs: T - 60_000, lat: 59.99, lon: 24.98 }, { atMs: T, lat: 60, lon: 25 }]): Ship =>
  ({ mmsi: 230999001, kind: "vessel", fixes, last: last(over) });

describe("shipMarkAt", () => {
  it("draws a ship at its newest report, full strength while fresh, pointing along its heading", () => {
    expect(shipMarkAt(ship(), T + 60_000, T + 60_000)).toMatchObject({ lat: 60, lon: 25, directionDeg: 85, alpha: 1, ageMs: 60_000 });
  });

  it("reaches as far as it could have gone since its newest report at its speed, and not between two reports", () => {
    // 12 knots for 10 minutes: 2 nautical miles, 3.704 km.
    expect(shipMarkAt(ship(), T + 600_000, T + 600_000)!.reachKm).toBeCloseTo(3.704, 6);
    expect(shipMarkAt(ship(), T - 30_000, T + 600_000)!.reachKm).toBeNull();
    expect(shipMarkAt(ship({ speedKn: null }), T + 600_000, T + 600_000)!.reachKm).toBeNull();
  });

  it("with the clock ahead of now, keeps each ship where it last reported, aged by the time now", () => {
    // The clock plays at 60 times by default: an hour ahead within a minute. There is nothing from the future to show.
    expect(shipMarkAt(ship(), T + 3 * KEEP_SILENT_MS, T + 60_000)).toMatchObject({ lat: 60, lon: 25, directionDeg: 85, alpha: 1, ageMs: 60_000 });
    expect(shipMarkAt(ship(), T + 3 * KEEP_SILENT_MS, T + KEEP_SILENT_MS + 1)).toBeNull();
  });

  it("moves it between two reports when the clock is between them, its age from the report before", () => {
    const mark = shipMarkAt(ship(), T - 30_000, T + 60_000)!;
    expect(mark.lat).toBeCloseTo(59.995, 4);
    expect(mark.ageMs).toBe(30_000);
  });

  it("points along its course when it gives no heading, and only if it is moving", () => {
    expect(shipMarkAt(ship({ headingDeg: null }), T, T)!.directionDeg).toBe(80);
    expect(shipMarkAt(ship({ headingDeg: null, speedKn: 0.4 }), T, T)!.directionDeg).toBeNull();
    expect(shipMarkAt(ship({ headingDeg: null, speedKn: null }), T, T)!.directionDeg).toBeNull();
  });

  it("fades it as its report ages, and draws none an hour after it, nor before the first report", () => {
    const now = T + 2 * KEEP_SILENT_MS;
    expect(shipMarkAt(ship(), T + KEEP_SILENT_MS / 2, now)!.alpha).toBeLessThan(1);
    expect(shipMarkAt(ship(), T + KEEP_SILENT_MS + 1, now)).toBeNull();
    expect(shipMarkAt(ship(), T - 60_001, now)).toBeNull();
  });
});

describe("shipsSpan", () => {
  it("covers the reports seen this visit and every time after: ahead of now, ships are as last reported", () => {
    const span = shipsSpan(new Map([[1, ship()], [2, { ...ship(), mmsi: 2, fixes: [{ atMs: T - 600_000, lat: 60, lon: 25 }] }]]));
    expect(span).toMatchObject({ label: "ships", fromMs: T - 600_000, toMs: Number.POSITIVE_INFINITY });
    expect(span!.covers).toBe("the time since 09:50 UTC, from this visit's first report");
    expect(shipsSpan(new Map())).toBeNull();
  });
});
