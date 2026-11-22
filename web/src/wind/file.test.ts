import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isFeedEnvelope } from "../feeds/envelope";
import { isWindRecords, toSteps, windSpan, windWhen, type WindRecords } from "./file";
import { sampleWind } from "./model";

const N = 360 * 181;
const H = 3_600_000;
const ISSUED = Date.UTC(2026, 10, 22, 6);
const iso = (ms: number) => new Date(ms).toISOString().replace(".000Z", "Z");

function records(steps = 3, change: (r: WindRecords) => WindRecords = (r) => r): WindRecords {
  const make = (k: number) => ({ valid: iso(ISSUED + 3 * H * k), u: new Array<number>(N).fill(10 * k), v: new Array<number>(N).fill(-5) });
  return change({ grid: { nx: 360, ny: 181, lo1: 0, la1: 90, dx: 1, dy: 1 }, issued: iso(ISSUED), steps: Array.from({ length: steps }, (_, k) => make(k)) });
}

describe("the wind file's records", () => {
  it("takes two to seven steps three hours apart on the 1° grid", () => {
    expect(isWindRecords(records(2))).toBe(true);
    expect(isWindRecords(records(7))).toBe(true);
    expect(isWindRecords(records(1))).toBe(false);
    expect(isWindRecords(records(8))).toBe(false);
  });

  it.each([
    ["another grid", (r: WindRecords) => ({ ...r, grid: { ...r.grid, nx: 361 } })],
    ["a grid starting elsewhere", (r: WindRecords) => ({ ...r, grid: { ...r.grid, la1: -90 } })],
    ["a first step that is not the issue time", (r: WindRecords) => ({ ...r, issued: iso(ISSUED - H) })],
    ["a step out of its place", (r: WindRecords) => ({ ...r, steps: [r.steps[0], r.steps[2], r.steps[1]] })],
    ["a time that is not an instant", (r: WindRecords) => ({ ...r, issued: "this morning" })],
    ["a short grid of values", (r: WindRecords) => ({ ...r, steps: r.steps.map((s) => ({ ...s, u: s.u.slice(1) })) })],
    ["a value that is not a whole number", (r: WindRecords) => ({ ...r, steps: r.steps.map((s, k) => (k === 1 ? { ...s, v: [0.5, ...s.v.slice(1)] } : s)) })],
    ["a wind faster than 150 m/s", (r: WindRecords) => ({ ...r, steps: r.steps.map((s, k) => (k === 2 ? { ...s, u: [...s.u.slice(1), 1501] } : s)) })],
  ])("refuses %s", (_, change) => {
    expect(isWindRecords(records(3, change))).toBe(false);
  });

  it("turns decimetres a second into fields of m/s at each step's time", () => {
    const steps = toSteps(records(3));
    expect(steps.map((s) => s.validMs)).toEqual([ISSUED, ISSUED + 3 * H, ISSUED + 6 * H]);
    expect(sampleWind(steps[2].field, 12.5, 41.9)).toEqual({ u: 2, v: -0.5 });
    expect(steps[0].field.u).toBeInstanceOf(Float32Array);
  });

  it("reads the committed sample, written by the Python job, through the same checks", () => {
    const file: unknown = JSON.parse(readFileSync("public/data/feeds/wind.json", "utf8"));
    expect(isFeedEnvelope(file, "wind")).toBe(true);
    const r = (file as { records: unknown }).records;
    expect(isWindRecords(r)).toBe(true);
    const steps = toSteps(r as WindRecords);
    // Row 0 is 90° N and column 0 is 0° E: the first value is the North Pole's, the 361st is 89° N, 0° E.
    const first = steps[0].field;
    expect(sampleWind(first, 0, 90).u).toBeCloseTo((r as WindRecords).steps[0].u[0] / 10, 5);
    expect(sampleWind(first, 0, 89).v).toBeCloseTo((r as WindRecords).steps[0].v[360] / 10, 5);
    expect(sampleWind(first, 1, 89).v).toBeCloseTo((r as WindRecords).steps[0].v[361] / 10, 5);
  });
});

describe("the wind's times in words", () => {
  const file = { issuedMs: ISSUED, fromMs: ISSUED, toMs: ISSUED + 18 * H };

  it("names the forecast's issue and the time it is shown for", () => {
    expect(windWhen(file, ISSUED + 4.5 * H)).toEqual({ inside: true, text: "GFS forecast of 06:00 UTC, 22 Nov 2026 · for 10:30 UTC" });
    expect(windWhen(file, ISSUED + 18 * H).text).toBe("GFS forecast of 06:00 UTC, 22 Nov 2026 · for 00:00 UTC, 23 Nov 2026");
  });

  it("says when the clock is outside the forecast, and what it covers", () => {
    expect(windWhen(file, ISSUED - 1)).toEqual({
      inside: false, text: "No wind for the clock's time: this forecast covers 06:00 UTC, 22 Nov 2026 to 00:00 UTC, 23 Nov 2026.",
    });
    expect(windWhen(file, ISSUED + 18 * H + 1).inside).toBe(false);
  });

  it("gives the clock a span of the forecast", () => {
    expect(windSpan(file)).toEqual({ label: "wind forecasts", fromMs: ISSUED, toMs: ISSUED + 18 * H,
      covers: "06:00 UTC, 22 Nov 2026 to 00:00 UTC, 23 Nov 2026" });
  });
});
