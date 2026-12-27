import { describe, expect, it } from "vitest";
import { emptyAt, emptySentence } from "../feeds/spans";
import { cycloneShownAt, decodeCyclones } from "../cyclones/cyclone";
import { fireShownAt } from "../fires/fire";
import { floodShownAt } from "../floods/flood";
import { perimeterShownAt } from "../fires/perimeter";
import { launchShownAt } from "../launches/launch";
import { cycloneSpan, fireSpan, floodSpan, launchSpan, perimeterSpan } from "./familySpans";

const H = 3_600_000;
const D = 24 * H;
const T = Date.UTC(2026, 10, 22, 9, 36);

describe("the span of time each family has data for", () => {
  it("launches: from 14 days before the first to a day after the last", () => {
    const s = launchSpan([{ netMs: T }, { netMs: T + 10 * D }])!;
    expect([s.fromMs, s.toMs]).toEqual([T - 14 * D, T + 11 * D]);
    expect(s.label).toBe("launches");
    expect(launchSpan([])).toBeNull();
  });

  it("perimeters: two days either side of the file's time", () => {
    const s = perimeterSpan(T);
    expect([s.fromMs, s.toMs]).toEqual([T - 2 * D, T + 2 * D]);
    expect(s.covers).toBe("the perimeters of 22 Nov 2026");
  });

  it("observed flood extents: from the first image to 90 days after the last, or 7 past the file's time", () => {
    const s = floodSpan([{ imagedMs: T - 30 * D }, { imagedMs: T - D }], T)!;
    expect([s.fromMs, s.toMs]).toEqual([T - 30 * D, T + 7 * D]);
    expect(s.label).toBe("observed flood extents");
    expect(s.covers).toBe("the areas imaged from 23 Oct 2026 to 21 Nov 2026");
    const old = floodSpan([{ imagedMs: T - 89 * D }], T)!;
    expect([old.fromMs, old.toMs]).toEqual([T - 89 * D, T + D]);
    expect(old.covers).toMatch(/^the areas imaged on /);
    expect(floodSpan([], T)).toBeNull();
  });

  it("fire detections: from the first detection to a day after the last", () => {
    const s = fireSpan([{ firstMs: T - 20 * H, lastMs: T - H }, { firstMs: T - 5 * H, lastMs: T }], T)!;
    expect([s.fromMs, s.toMs]).toEqual([T - 20 * H, T + D]);
    expect(s.covers).toBe("the 24 hours to 09:36 UTC on 22 Nov 2026");
  });

  it("cyclone forecasts: from the first track point to the last forecast point", () => {
    const s = cycloneSpan([{ trackMs: [T - 2 * D, T - D], forecastMs: [T + D], fileTrueAtMs: T }, { trackMs: [T - 3 * D], forecastMs: [], fileTrueAtMs: T }])!;
    expect([s.fromMs, s.toMs]).toEqual([T - 3 * D, T + D]);
    expect(cycloneSpan([])).toBeNull();
  });

  it("cyclone forecasts: one with no track is drawn within a day of its file's time, so it is in the span", () => {
    const s = cycloneSpan([{ trackMs: [], forecastMs: [], fileTrueAtMs: T }])!;
    expect([s.fromMs, s.toMs]).toEqual([T - D, T + D]);
  });

  it("agree with the rules that draw each family, at their edges", () => {
    const edges = (from: number, to: number) => [from - 1, from, to, to + 1];
    const l = { netMs: T } as Parameters<typeof launchShownAt>[0];
    const ls = launchSpan([l])!;
    expect(edges(ls.fromMs, ls.toMs).map((ms) => launchShownAt(l, ms))).toEqual([false, true, true, false]);
    const p = { discoveredMs: null } as Parameters<typeof perimeterShownAt>[0];
    const ps = perimeterSpan(T);
    expect(edges(ps.fromMs, ps.toMs).map((ms) => perimeterShownAt(p, T, ms))).toEqual([false, true, true, false]);
    const flood = { imagedMs: T - D };
    const fl = floodSpan([flood], T)!;
    expect(edges(fl.fromMs, fl.toMs).map((ms) => floodShownAt(flood, T, ms))).toEqual([false, true, true, false]);
    const f = { firstMs: T - 20 * H, lastMs: T - H } as Parameters<typeof fireShownAt>[0];
    const fs = fireSpan([f], T)!;
    expect(edges(fs.fromMs, fs.toMs).map((ms) => fireShownAt(f, ms))).toEqual([false, true, true, false]);
    const [c] = decodeCyclones([{ id: "x", name: "X", title: null, alert: null, countries: null, agency: null, lat: 0, lon: 0,
      max_wind_kmh: null, severity: null, issued: null, track: [], forecast: [], cone: null, report: null }], "GDACS");
    const cs = cycloneSpan([{ ...c, fileTrueAtMs: T }])!;
    expect(edges(cs.fromMs, cs.toMs).map((ms) => cycloneShownAt(c, ms, T))).toEqual([false, true, true, false]);
    const tracked = { ...c, track: [{ at: "2026-11-21T06:00:00Z", lon: 0, lat: 0, class: null }], trackMs: [Date.parse("2026-11-21T06:00:00Z")] };
    const ts = cycloneSpan([{ ...tracked, fileTrueAtMs: T }])!;
    expect(edges(ts.fromMs, ts.toMs).map((ms) => cycloneShownAt(tracked, ms, T))).toEqual([false, true, true, false]);
  });

  it("are said in one sentence when the clock is outside them", () => {
    const spans = [fireSpan([{ firstMs: T - 20 * H, lastMs: T }], T)!, perimeterSpan(T)];
    expect(emptySentence(emptyAt(spans, T - 3 * D))).toBe(
      "Nothing at this time from fire detections, which cover the 24 hours to 09:36 UTC on 22 Nov 2026, or mapped perimeters, which cover the perimeters of 22 Nov 2026.");
    expect(emptySentence(emptyAt(spans, T))).toBeNull();
  });
});
