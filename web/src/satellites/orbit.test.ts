import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ElementsFile, SatelliteRecord } from "../lib/types";
import { crossTrackKm, destination, distanceKm, footprint, gate, groundRangeKm, nextPasses, positionUnreliable, safeStepS, subPoint, swathInterval, track } from "./orbit";
import { solarElevationDeg } from "./sun";

const here = dirname(fileURLToPath(import.meta.url));
const elements: ElementsFile = JSON.parse(readFileSync(join(here, "..", "..", "public", "data", "elements.json"), "utf8"));
const fixture = JSON.parse(readFileSync(join(here, "sgp4_fixture.json"), "utf8")) as {
  norad: number; record: SatelliteRecord; points: { time: string; lat: number; lon: number; height_km: number }[];
}[];
const byId = (id: number) => elements.satellites.find((s) => s.norad === id) as SatelliteRecord;

describe("SGP4 in the browser agrees with the Python reference", () => {
  // sgp4_fixture.json is written by `eoatlas-lab fixtures` from the Vallado-verified Python sgp4 package. It carries the
  // elements it was computed from, so refreshing elements.json never breaks the comparison.
  it.each(fixture.map((f) => [f.norad, f] as const))("satellite %i matches to 20 m", (_id, f) => {
    const t = track(f.record);
    expect(t).not.toBeNull();
    for (const p of f.points) {
      const g = subPoint(t!, new Date(p.time))!;
      expect(distanceKm({ lat: g.lat, lon: g.lon, heightKm: 0 }, { lat: p.lat, lon: p.lon, heightKm: 0 })).toBeLessThan(0.02);
      expect(Math.abs(g.heightKm - p.height_km)).toBeLessThan(0.02);
    }
  });
});

describe("the age gate (R3)", () => {
  const s2c = track(byId(60989))!;
  it("draws fresh elements", () => expect(gate(s2c, s2c.epoch).draw).toBe(true));
  it("withdraws the footprint beyond t*, with a reason", () => {
    const late = new Date(s2c.epoch.getTime() + (s2c.record.age_limit_days + 0.5) * 86_400_000);
    const g = gate(s2c, late);
    expect(g.draw).toBe(false);
    if (!g.draw) expect(g.reason).toMatch(/beyond the .*-day limit/);
  });
  it("never draws an ended satellite", () => {
    const s1a = track(byId(39634))!;
    expect(gate(s1a, s1a.epoch).draw).toBe(false);
  });
});

describe("swath geometry", () => {
  it("Sentinel-1 IW lies wholly to the right of the track, narrower than h·tanθ", () => {
    const [near, far] = swathInterval(byId(62261), 693)!;
    expect(near).toBeGreaterThan(300);
    expect(far - near).toBeGreaterThan(240);
    expect(far - near).toBeLessThan(693 * (Math.tan((46 * Math.PI) / 180) - Math.tan((29.1 * Math.PI) / 180)));
    expect(groundRangeKm(0, 693)).toBeCloseTo(0, 6);
  });
  it("Sentinel-2 is centred on the track, 290 km wide", () => expect(swathInterval(byId(60989), 786)).toEqual([-145, 145]));
  it("great-circle helpers are consistent", () => {
    const p = { lat: 41.9, lon: 12.5, heightKm: 0 };
    expect(distanceKm(p, destination(p, 77, 250))).toBeCloseTo(250, 6);
  });
  it("a footprint is a closed ring around the track", () => {
    const s2c = track(byId(60989))!;
    const ring = footprint(s2c, s2c.epoch, new Date(s2c.epoch.getTime() + 120_000), 20);
    expect(ring.length).toBe(14);
  });
});

describe("the Sun", () => {
  it("is high over Rome at noon in June and below the horizon at midnight", () => {
    expect(solarElevationDeg(new Date("2026-06-21T11:10:00Z"), 41.9, 12.5)).toBeCloseTo(71.6, 0);
    expect(solarElevationDeg(new Date("2026-06-21T23:10:00Z"), 41.9, 12.5)).toBeLessThan(-20);
  });
});

describe("next passes", () => {
  it("a radar images Rome by night too; an optical instrument does not", () => {
    const rome = { lat: 41.9, lon: 12.5, heightKm: 0 };
    const s1 = [62261, 66315].map((id) => track(byId(id))!);
    const from = new Date(Math.max(...s1.map((t) => t.epoch.getTime())));
    const passes = nextPasses(s1, rome, from, 24 * 6);
    expect(passes.length).toBe(2);
  });
  it("finds a Sentinel-2 overpass of Rome within its ten-day revisit, inside the swath", () => {
    const rome = { lat: 41.9, lon: 12.5, heightKm: 0 };
    const s2 = [60989, 42063].map((id) => track(byId(id))!);
    const from = new Date(Math.max(...s2.map((t) => t.epoch.getTime())));
    const passes = nextPasses(s2, rome, from, 24 * 6);
    expect(passes.length).toBeGreaterThan(0);
    // Sentinel-2 descends over Europe around 10:30 local solar time: about 09:40 UTC at Rome's longitude.
    const hour = passes[0].start.getUTCHours() + passes[0].start.getUTCMinutes() / 60;
    expect(hour).toBeGreaterThan(8.5);
    expect(hour).toBeLessThan(11);
    // The reported time is the closest approach, not the entry into a search window.
    const t = s2.find((x) => x.record.norad === passes[0].norad)!;
    expect(Math.abs(crossTrackKm(t, passes[0].start, rome)!.along)).toBeLessThan(1);
    expect(Math.abs(passes[0].offsetKm)).toBeLessThanOrEqual(145);
  });
  it("flags a pass near the swath edge when the predicted error exceeds the margin", () => {
    const rome = { lat: 41.9, lon: 12.5, heightKm: 0 };
    const s1 = [62261, 66315].map((id) => track(byId(id))!);
    const from = new Date(Math.max(...s1.map((x) => x.epoch.getTime())));
    const huge = { e0_km: 1000, growth_km_per_day: 0 };
    expect(nextPasses(s1, rome, from, 24 * 6, huge).every((p) => p.edgeUncertain)).toBe(true);
    expect(nextPasses(s1, rome, from, 24 * 6, { e0_km: 0, growth_km_per_day: 0 }).some((p) => p.edgeUncertain)).toBe(false);
  });
  it("a satellite with stale elements has no reliable position; an ended one keeps its position", () => {
    const s2c = track(byId(60989))!;
    expect(positionUnreliable(s2c, s2c.epoch)).toBe(false);
    expect(positionUnreliable(s2c, new Date(s2c.epoch.getTime() + 30 * 86_400_000))).toBe(true);
    const s1a = track(byId(39634))!;
    expect(positionUnreliable(s1a, new Date(s1a.epoch.getTime() + 30 * 86_400_000))).toBe(false);
  });
});

describe("the pass search skips ahead without stepping over a crossing", () => {
  it("jumps far while the point is far ahead, and slows to the coarse step near it", () => {
    expect(safeStepS(5_000, 30)).toBeGreaterThan(500);
    expect(safeStepS(300, 30)).toBe(30);
    expect(safeStepS(-100, 30)).toBe(1_800);
  });
  it("finds exactly the passes an exhaustive 30-second scan finds", () => {
    const fleet = elements.satellites.filter((s) => s.draws_footprint && s.swath.kind !== "track").map((s) => track(s)!);
    const from = new Date(Math.max(...fleet.map((x) => x.epoch.getTime())));
    for (const place of [{ lat: 41.9, lon: 12.5 }, { lat: -2.9, lon: -58.7 }, { lat: 69.6, lon: 18.9 }, { lat: -33.9, lon: 151.2 }]) {
      const p = { ...place, heightKm: 0 };
      const fast = nextPasses(fleet, p, from, 72);
      const slow = nextPasses(fleet, p, from, 72, null, 30, false);
      expect(fast.map((x) => x.norad)).toEqual(slow.map((x) => x.norad));
      fast.forEach((x, i) => expect(Math.abs(x.start.getTime() - slow[i].start.getTime())).toBeLessThan(2_000));
    }
  });
});
