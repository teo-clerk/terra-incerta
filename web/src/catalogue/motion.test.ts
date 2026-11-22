// Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/layers/satellites/motion.test.mjs
// Changes: vitest; compared with SGP4 turned Earth-fixed by satellite.js (not through Cesium's geodetic), plus a
// Sentinel from this site's elements.

import { readFileSync } from "node:fs";
import { gstime, eciToEcf, json2satrec, propagate, twoline2satrec, type SatRec } from "satellite.js";
import { describe, expect, it } from "vitest";
import type { ElementsFile } from "../lib/types";
import { decodeObjects, type CatalogueRecords, type FeedName } from "./decode";
import { ORBIT_SAMPLE_LENGTH, reckonEarthFixed, sampleOrbit, sampleOrbitInto } from "./motion";
import { MAX_RECKON_MS, RESAMPLE_MS } from "./resample";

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

  it("keeps every object in the committed feeds within 60 m of SGP4 at the resample interval and 1.3 km at the cap", () => {
    // The worst in the samples is the lowest orbit (a decaying rocket body at 16 revolutions a day), not the ISS.
    const worst: Record<number, { m: number; who: string }> = { [RESAMPLE_MS]: { m: 0, who: "" }, [MAX_RECKON_MS]: { m: 0, who: "" } };
    // The published catalogue, and Starlink's sample (kept as a fixture: its file is not published).
    const paths: Record<FeedName, string> = { catalogue: "../../public/data/feeds/catalogue.json", starlink: "./fixtures/starlink.json" };
    for (const feed of ["catalogue", "starlink"] as FeedName[]) {
      const file = JSON.parse(readFileSync(new URL(paths[feed], import.meta.url), "utf8")) as { records: CatalogueRecords; true_at: string };
      const at = Date.parse(file.true_at);
      for (const o of decodeObjects(file.records, feed)) {
        const s = o.satrec && sampleOrbit(o.satrec, at);
        if (!o.satrec || !s) continue;
        for (const span of [RESAMPLE_MS, MAX_RECKON_MS]) {
          for (const t of [at + span, at - span]) {
            const m = gap(reckoned(s, t), bySgp4(o.satrec, t));
            if (m > worst[span].m) worst[span] = { m, who: `${o.name} (${o.norad})` };
          }
        }
      }
    }
    expect(worst[RESAMPLE_MS].m, worst[RESAMPLE_MS].who).toBeLessThan(60);
    expect(worst[MAX_RECKON_MS].m, worst[MAX_RECKON_MS].who).toBeLessThan(1300);
  });

  it("writes the same sample into a shared buffer at any offset, and reckons from there", () => {
    const one = sampleOrbit(ISS, AT_MS)!;
    const buffer = new Float64Array(3 * ORBIT_SAMPLE_LENGTH);
    expect(sampleOrbitInto(ISS, AT_MS, buffer, 2 * ORBIT_SAMPLE_LENGTH)).toBe(true);
    expect(Array.from(buffer.subarray(2 * ORBIT_SAMPLE_LENGTH))).toEqual(Array.from(one));
    const at = AT_MS + 20_000;
    const gmst = gstime(new Date(at));
    expect(reckonEarthFixed(buffer, at, gmst, { x: 0, y: 0, z: 0 }, 2 * ORBIT_SAMPLE_LENGTH)).toEqual(reckonEarthFixed(one, at, gmst, { x: 0, y: 0, z: 0 }));
  });
});
