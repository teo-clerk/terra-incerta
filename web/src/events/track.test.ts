import { describe, expect, it } from "vitest";
import { appearsBy, driftKm, positionAt } from "./track";
import type { EarthEvent, Report } from "./types";

const H = 3_600_000;
const r = (hour: number, lat: number, lon: number): Report => ({ at: hour * H, lat, lon, magnitude: null });

describe("where a tracked event is at the clock's time", () => {
  const track = [r(0, 10, 140), r(6, 12, 138), r(12, 16, 134)];
  it("is the report itself at a report's time, and in between it moves in a straight line", () => {
    expect(positionAt(track, 6 * H)).toEqual({ lat: 12, lon: 138 });
    expect(positionAt(track, 3 * H)).toEqual({ lat: 11, lon: 139 });
  });
  it("waits at the first report before it and stays at the last one after it", () => {
    expect(positionAt(track, -5 * H)).toEqual({ lat: 10, lon: 140 });
    expect(positionAt(track, 99 * H)).toEqual({ lat: 16, lon: 134 });
  });
  it("crosses the antimeridian the short way, not round the world", () => {
    const p = positionAt([r(0, 0, 179), r(2, 0, -179)], 1 * H);
    expect(Math.abs(p.lon)).toBeCloseTo(180, 6);
    expect(positionAt([r(0, 0, 179), r(4, 0, -179)], 3 * H).lon).toBeCloseTo(-179.5, 6);
  });
});

describe("how far a tracked event has drifted", () => {
  it("adds the great-circle legs between reports: a degree of latitude is about 111 km", () => {
    expect(driftKm([r(0, 0, 0), r(1, 1, 0), r(2, 2, 0)])).toBeCloseTo(222.4, 0);
    expect(driftKm([r(0, 5, 5)])).toBe(0);
  });
});

describe("when an event appears on the globe", () => {
  const event = { reports: [r(10, 0, 0), r(20, 0, 0)] } as Pick<EarthEvent, "reports">;
  it("is once the clock reaches its first report, and it stays after the last", () => {
    expect(appearsBy(event, 9 * H)).toBe(false);
    expect(appearsBy(event, 10 * H)).toBe(true);
    expect(appearsBy(event, 30 * H)).toBe(true);
  });
});
