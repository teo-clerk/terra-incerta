import { describe, expect, it } from "vitest";
import type { CatalogueObject } from "./decode";
import { findObjects } from "./find";

const obj = (norad: number, name: string): CatalogueObject => ({
  norad, name, cospar: "", groups: [], cls: "weather", epochMs: 0, meanMotion: 15, eccentricity: 0.001, inclinationDeg: 50, satrec: null,
});
const ALL = [obj(25544, "ISS (ZARYA)"), obj(48274, "CSS (TIANHE)"), obj(43013, "NOAA 20"), obj(33591, "NOAA 19"), obj(29155, "GOES 13")];

describe("finding a catalogue object by name or number", () => {
  it("finds nothing for an empty or blank query", () => {
    expect(findObjects(ALL, "", 10)).toEqual([]);
    expect(findObjects(ALL, "   ", 10)).toEqual([]);
  });

  it("matches names regardless of case, names that start with the query first, then alphabetically", () => {
    expect(findObjects(ALL, "noaa", 10).map((o) => o.name)).toEqual(["NOAA 19", "NOAA 20"]);
    expect(findObjects(ALL, "tian", 10).map((o) => o.norad)).toEqual([48274]);
    expect(findObjects([obj(1, "X NOAA"), ...ALL], "noaa", 10).map((o) => o.name)).toEqual(["NOAA 19", "NOAA 20", "X NOAA"]);
  });

  it("matches a catalogue number exactly first, then by its start", () => {
    expect(findObjects(ALL, "25544", 10).map((o) => o.norad)).toEqual([25544]);
    expect(findObjects([obj(2554, "A"), ...ALL], "2554", 10).map((o) => o.norad)).toEqual([2554, 25544]);
  });

  it("returns at most the number asked for", () => {
    expect(findObjects(ALL, "o", 2)).toHaveLength(2);
  });
});
