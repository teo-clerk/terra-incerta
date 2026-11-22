import { describe, expect, it } from "vitest";
import type { CatalogueObject } from "./decode";
import { CATALOGUE_KEYS, elementAgeDays, hiddenSentence, tallies } from "./tally";

const DAY = 86_400_000;
const AT = Date.UTC(2026, 10, 22, 12);

const obj = (norad: number, cls: CatalogueObject["cls"], ageDays: number): CatalogueObject => ({
  norad, name: `OBJ ${norad}`, cospar: "", groups: [], cls, epochMs: AT - ageDays * DAY,
  meanMotion: 15, eccentricity: 0.001, inclinationDeg: 50, satrec: null,
});

describe("the catalogue's tallies at the clock's time", () => {
  it("lists every class in legend order with Starlink last", () => {
    expect(CATALOGUE_KEYS.at(-1)).toBe("starlink");
    expect(CATALOGUE_KEYS[0]).toBe("stations");
  });

  it("measures element age against the clock either side of the epoch", () => {
    expect(elementAgeDays(obj(1, "weather", 3), AT)).toBeCloseTo(3);
    expect(elementAgeDays(obj(1, "weather", -3), AT)).toBeCloseTo(-3);
  });

  it("counts each class and how many are too old to draw at the clock's time, either side", () => {
    const t = tallies([obj(1, "weather", 1), obj(2, "weather", 15), obj(3, "weather", -20), obj(4, "navigation", 0)], AT);
    expect(t.weather).toEqual({ total: 3, tooOld: 2 });
    expect(t.navigation).toEqual({ total: 1, tooOld: 0 });
    expect(t.stations).toBeUndefined();
  });

  it("says why objects are not drawn, and nothing when all are", () => {
    expect(hiddenSentence({ total: 30, tooOld: 0 })).toBeNull();
    expect(hiddenSentence({ total: 30, tooOld: 1 })).toBe("1 not drawn at this time: its elements are more than 14 days from the clock's time.");
    expect(hiddenSentence({ total: 30, tooOld: 4 })).toBe("4 not drawn at this time: their elements are more than 14 days from the clock's time.");
  });
});
