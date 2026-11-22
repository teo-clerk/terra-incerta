// Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/layers/satellites/motion.test.mjs
// Changes: vitest; compared with SGP4 turned Earth-fixed by satellite.js (not through Cesium's geodetic), plus a
// Sentinel from this site's elements.

import { readFileSync } from "node:fs";
import { gstime, eciToEcf, json2satrec, propagate, twoline2satrec, type SatRec } from "satellite.js";
import { describe, expect, it } from "vitest";
import type { ElementsFile } from "../lib/types";
import { ORBIT_SAMPLE_LENGTH, reckonEarthFixed, sampleOrbit } from "./motion";

const ISS = twoline2satrec(
  "1 25544U 98067A   08264.51782528 -.00002182  00000-0 -11606-4 0  2927",
  "2 25544  51.6416 247.4627 0006703 130.5360 325.0288 15.72125391563537",
);
const AT_MS = Date.UTC(2008, 8, 20, 12, 30, 0);

/** SGP4's point, Earth-fixed, in metres. */
function bySgp4(satrec: SatRec, atMs: number): { x: number; y: number; z: number } {
  const pv = propagate(satrec, new Date(atMs));
  if (!pv || typeof pv.position === "boolean") throw new Error("no state");
  const f = eciToEcf(pv.position, gstime(new Date(atMs)));
  return { x: f.x * 1000, y: f.y * 1000, z: f.z * 1000 };
}

function reckoned(sample: Float64Array, atMs: number) {
  return reckonEarthFixed(sample, atMs, gstime(new Date(atMs)), { x: 0, y: 0, z: 0 });
}

const gap = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

function sampled(satrec: SatRec, atMs: number): Float64Array {
  const s = sampleOrbit(satrec, atMs);
  if (!s) throw new Error("no sample");
  return s;
}

describe("a satellite reckoned from one SGP4 sample", () => {
  it("holds its time, position, velocity, acceleration and jerk", () => {
    const s = sampled(ISS, AT_MS);
    expect(s).toHaveLength(ORBIT_SAMPLE_LENGTH);
    expect(s[0]).toBe(AT_MS);
    expect(Math.hypot(s[1], s[2], s[3])).toBeGreaterThan(6600);
    expect(Math.hypot(s[4], s[5], s[6])).toBeGreaterThan(7);
  });

  it("is where SGP4 puts it at its own time", () => {
    expect(gap(reckoned(sampled(ISS, AT_MS), AT_MS), bySgp4(ISS, AT_MS))).toBeLessThan(1);
  });

  it("keeps to SGP4's track between samples, forwards and backwards", () => {
    const s = sampled(ISS, AT_MS);
    for (const [seconds, withinM] of [[0.016, 1], [1, 2], [10, 2], [30, 10], [60, 50], [-30, 10]] as const) {
      const at = AT_MS + seconds * 1000;
      expect(gap(reckoned(s, at), bySgp4(ISS, at)), `${seconds} s`).toBeLessThan(withinM);
    }
  });

  it("moves every frame at orbital speed over the ground", () => {
    const s = sampled(ISS, AT_MS);
    const speed = gap(reckoned(s, AT_MS + 500), reckoned(s, AT_MS + 516)) / 0.016;
    expect(speed).toBeGreaterThan(7000);
    expect(speed).toBeLessThan(8000);
  });

  it("keeps a Sentinel from this site's elements within 10 m of SGP4 over 30 s", () => {
    const elements: ElementsFile = JSON.parse(readFileSync(new URL("../../public/data/elements.json", import.meta.url), "utf8"));
    const record = elements.satellites.find((r) => r.norad === 60989);
    if (!record?.omm) throw new Error("no Sentinel-2C elements");
    const satrec = json2satrec(record.omm as unknown as Parameters<typeof json2satrec>[0]);
    const at = new Date(record.epoch!).getTime() + 3_600_000;
    const s = sampled(satrec, at);
    expect(gap(reckoned(s, at + 30_000), bySgp4(satrec, at + 30_000))).toBeLessThan(10);
  });

  it("gives no sample where SGP4 has no state", () => {
    const decayed = twoline2satrec(
      "1 25544U 98067A   08264.51782528 -.00002182  00000-0 -11606-4 0  2927",
      "2 25544  51.6416 247.4627 9990000 130.5360 325.0288 15.72125391563537",
    );
    expect(sampleOrbit(decayed, AT_MS + 365 * 86_400_000)).toBeNull();
  });
});
