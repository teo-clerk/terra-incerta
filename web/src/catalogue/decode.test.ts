import { readFileSync } from "node:fs";
import { propagate } from "satellite.js";
import { describe, expect, it } from "vitest";
import { isFeedEnvelope } from "../feeds/envelope";
import { decodeObjects, isCatalogueRecords, type CatalogueRecords } from "./decode";

// The published catalogue, and Starlink's sample: a fixture only, as its file is not published.
const SAMPLE_AT: Record<string, string> = { catalogue: "../../public/data/feeds/catalogue.json", starlink: "./fixtures/starlink.json" };
const sample = (feed: string) => JSON.parse(readFileSync(new URL(SAMPLE_AT[feed], import.meta.url), "utf8")) as { records: unknown };

/** A right-to-left override, built here so no invisible control sits in the source. */
const RLO = String.fromCharCode(0x202e);

const tiny = (): CatalogueRecords => ({
  groups: ["stations", "visual"], count: 1,
  norad: [25544], name: ["ISS (ZARYA)"], cospar: ["1998-067A"], bits: [3], epoch: [Date.UTC(2026, 10, 22, 1)],
  n: [15.5], e: [0.0005], i: [51.6], raan: [10], argp: [20], ma: [30], bstar: [0.0001], ndot: [0.00001], nddot: [0],
});

describe("the catalogue's records", () => {
  it("accept the committed samples", () => {
    for (const feed of ["catalogue", "starlink"]) {
      const file = sample(feed);
      expect(isFeedEnvelope(file, feed)).toBe(true);
      expect(isCatalogueRecords(file.records)).toBe(true);
    }
  });

  it("refuse columns of unequal length, a count that is not theirs, or values SGP4 cannot use", () => {
    expect(isCatalogueRecords(tiny())).toBe(true);
    expect(isCatalogueRecords({ ...tiny(), count: 2 })).toBe(false);
    expect(isCatalogueRecords({ ...tiny(), n: [] })).toBe(false);
    expect(isCatalogueRecords({ ...tiny(), e: [1.2] })).toBe(false);
    expect(isCatalogueRecords({ ...tiny(), n: [Number.NaN] })).toBe(false);
    expect(isCatalogueRecords({ ...tiny(), norad: [0] })).toBe(false);
    expect(isCatalogueRecords({ ...tiny(), name: [5] })).toBe(false);
    expect(isCatalogueRecords({ ...tiny(), groups: "stations" })).toBe(false);
    expect(isCatalogueRecords({ ...tiny(), count: 50_001 })).toBe(false);
    const two = { ...tiny(), count: 2, norad: [25544, 25544], name: ["A", "B"], cospar: ["", ""], bits: [1, 1], epoch: [0, 0],
      n: [15, 15], e: [0, 0], i: [1, 1], raan: [1, 1], argp: [1, 1], ma: [1, 1], bstar: [0, 0], ndot: [0, 0], nddot: [0, 0] };
    expect(isCatalogueRecords(two)).toBe(false);
    expect(isCatalogueRecords({ ...two, norad: [25544, 25545] })).toBe(true);
    for (const bad of [null, [], "x"]) expect(isCatalogueRecords(bad)).toBe(false);
  });
});

describe("catalogue objects", () => {
  it("carry their name, groups, class and a ready SGP4 record", () => {
    const [iss] = decodeObjects(tiny(), "catalogue");
    expect(iss).toMatchObject({ norad: 25544, name: "ISS (ZARYA)", cospar: "1998-067A", groups: ["stations", "visual"], cls: "stations" });
    expect(iss.epochMs).toBe(Date.UTC(2026, 10, 22, 1));
    const pv = propagate(iss.satrec!, new Date(Date.UTC(2026, 10, 22, 2)));
    expect(pv && typeof pv.position !== "boolean").toBe(true);
  });

  it("are all Starlink in Starlink's file, and a slice can be decoded at a time", () => {
    const file = sample("starlink").records as CatalogueRecords;
    const slice = decodeObjects(file, "starlink", 100, 110);
    expect(slice).toHaveLength(10);
    expect(slice.every((o) => o.cls === "starlink")).toBe(true);
    expect(slice[0].norad).toBe(file.norad[100]);
  });

  it("clean a name for printing", () => {
    const [o] = decodeObjects({ ...tiny(), name: [`ISS${RLO} (ZARYA)\u0007`] }, "catalogue");
    expect(o.name).toBe("ISS (ZARYA)");
  });
});

describe("where a catalogue object is", () => {
  it("gives the station below its tilt and at its height", async () => {
    const { whereIs } = await import("./where");
    const [iss] = decodeObjects(tiny(), "catalogue");
    const p = whereIs(iss, new Date(Date.UTC(2026, 10, 22, 2)))!;
    expect(Math.abs(p.lat)).toBeLessThanOrEqual(51.7);
    expect(p.heightKm).toBeGreaterThan(350);
    expect(p.heightKm).toBeLessThan(450);
    expect(whereIs({ ...iss, satrec: null }, new Date())).toBeNull();
  });
});
