import { Cartesian3 } from "@cesium/core";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ElementsFile } from "../lib/types";
import { bandHalfKm, bandPoints, bandReachKm } from "./band";
import { subPoint, track, type Tracked } from "./orbit";

const elements = JSON.parse(readFileSync(new URL("../../public/data/elements.json", import.meta.url), "utf8")) as ElementsFile;
const fleet = elements.satellites.map(track).filter((t): t is Tracked => t !== null);
const AT = new Date(fleet[0].epoch.getTime() + 3 * 86_400_000);
const LAW = elements.error_model;

const arcKm = (ps: { x: number; y: number; z: number }[]) =>
  ps.slice(1).reduce((sum, p, k) => sum + Math.hypot(p.x - ps[k].x, p.y - ps[k].y, p.z - ps[k].z), 0) / 1000;

describe("the uncertainty band along a curated satellite's path", () => {
  it.each(fleet.slice(0, 4).map((t) => [t.record.name, t] as const))("is centred on where %s is drawn", (_, t) => {
    const ps = bandPoints(t.satrec, AT, 20)!;
    const p = subPoint(t, AT)!;
    const dot = Cartesian3.fromDegrees(p.lon, p.lat, p.heightKm * 1000);
    const mid = ps[(ps.length - 1) / 2];
    expect(Math.hypot(mid.x - dot.x, mid.y - dot.y, mid.z - dot.z)).toBeLessThan(5);
  });

  it("reaches the error ahead and behind, along the orbit", () => {
    const t = fleet[0];
    for (const km of [2, 50, 800]) expect(arcKm(bandPoints(t.satrec, AT, km)!)).toBeCloseTo(2 * km, km < 10 ? 1 : -1);
  });

  it("follows the path, not a straight line, when the error is long", () => {
    const ps = bandPoints(fleet[0].satrec, AT, 2000)!;
    const chord = Math.hypot(ps.at(-1)!.x - ps[0].x, ps.at(-1)!.y - ps[0].y, ps.at(-1)!.z - ps[0].z) / 1000;
    expect(chord).toBeLessThan(arcKm(ps) - 10);
  });

  it("reaches at most a quarter of an orbit each way, in steps short enough to stay on the orbit", () => {
    const t = fleet[0];
    const ps = bandPoints(t.satrec, AT, 100_000)!;
    const periodS = ((2 * Math.PI) / t.satrec.no) * 60;
    const r = Math.hypot(ps[0].x, ps[0].y, ps[0].z) / 1000;
    // Half an orbit long, give or take the orbit's own shape.
    expect(arcKm(ps)).toBeGreaterThan(0.9 * Math.PI * r);
    expect(arcKm(ps)).toBeLessThan(1.1 * Math.PI * r);
    expect(ps.length % 2).toBe(1);
    for (let k = 1; k < ps.length; k++) expect(Math.hypot(ps[k].x - ps[k - 1].x, ps[k].y - ps[k - 1].y, ps[k].z - ps[k - 1].z) / 1000).toBeLessThan(600);
    // The reach the card states is the same quarter orbit, within the orbit's own shape.
    expect(bandReachKm(t.satrec)).toBeGreaterThan(0.45 * arcKm(ps));
    expect(bandReachKm(t.satrec)).toBeLessThan(0.55 * arcKm(ps) * 1.1);
    expect(periodS).toBeGreaterThan(80 * 60);
  });

  it("is nothing for no error or a broken one", () => {
    expect(bandPoints(fleet[0].satrec, AT, 0)).toBeNull();
    expect(bandPoints(fleet[0].satrec, AT, Number.NaN)).toBeNull();
  });

  it("is as long as the measured error at the elements' age, either side of their epoch", () => {
    const t = fleet[0];
    const after = bandHalfKm(LAW, t, new Date(t.epoch.getTime() + 5 * 86_400_000));
    const before = bandHalfKm(LAW, t, new Date(t.epoch.getTime() - 5 * 86_400_000));
    expect(after).toBeGreaterThan(bandHalfKm(LAW, t, t.epoch)!);
    expect(before).toBeCloseTo(after!, 9);
    expect(bandHalfKm(null, t, AT)).toBeNull();
  });
});
