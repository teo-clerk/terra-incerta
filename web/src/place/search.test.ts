import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { describePoint, isPlaceIndex, nearestPlace, normalise, searchPlaces, type PlaceIndex } from "./search";

const here = dirname(fileURLToPath(import.meta.url));
const shipped: unknown = JSON.parse(readFileSync(join(here, "..", "..", "public", "data", "places.json"), "utf8"));

const index: PlaceIndex = {
  source: "test", licence: "Public domain",
  places: [
    ["São Paulo", "Brazil", -23.558, -46.625, 18_845_000],
    ["Naples", "Italy", 40.85, 14.27, 2_250_000],
    ["Rome", "Italy", 41.896, 12.483, 3_339_000],
    ["Frascati", "Italy", 41.808, 12.681, 21_000],
    ["Naples", "United States of America", 26.142, -81.794, 20_000],
    ["Port-au-Prince", "Haiti", 18.541, -72.336, 1_998_000],
  ],
};

describe("the shipped place index", () => {
  it("passes its shape check and holds thousands of places, largest first", () => {
    expect(isPlaceIndex(shipped)).toBe(true);
    const places = (shipped as PlaceIndex).places;
    expect(places.length).toBeGreaterThan(5_000);
    expect(places[0][4]).toBeGreaterThanOrEqual(places[100][4]);
  });
  it("rejects a malformed index", () => {
    expect(isPlaceIndex({ places: [["Rome", "Italy", "north", 12, 1]] })).toBe(false);
    expect(isPlaceIndex({ places: "Rome" })).toBe(false);
  });
});

describe("searching by name, offline", () => {
  it("ignores case, accents and punctuation", () => {
    expect(normalise("  São-Paulo ")).toBe("sao paulo");
    expect(searchPlaces(index, "sao pa")[0].name).toBe("São Paulo");
  });
  it("puts name prefixes first and, among equals, the larger place", () => {
    const hits = searchPlaces(index, "naples");
    expect(hits.map((h) => h.country)).toEqual(["Italy", "United States of America"]);
  });
  it("narrows by country after a comma", () => {
    expect(searchPlaces(index, "naples, united").map((h) => h.country)).toEqual(["United States of America"]);
  });
  it("finds a word inside a name, after the prefixes", () => {
    expect(searchPlaces(index, "prince")[0].name).toBe("Port-au-Prince");
  });
  it("answers nothing to a one-letter query or to no match", () => {
    expect(searchPlaces(index, "r")).toEqual([]);
    expect(searchPlaces(index, "atlantis")).toEqual([]);
  });
});

describe("naming a clicked point honestly", () => {
  it("finds the nearest place and its distance", () => {
    const near = nearestPlace(index, 41.83, 12.67, 50);
    expect(near?.name).toBe("Frascati");
    expect(near?.km).toBeGreaterThan(1);
    expect(near?.km).toBeLessThan(5);
  });
  it("returns nothing beyond the radius", () => {
    expect(nearestPlace(index, 0, -30, 150)).toBeNull();
  });
  it("calls a point near a town by that town, and a far one by its coordinates and distance", () => {
    expect(describePoint(index, 41.83, 12.67)).toEqual({ title: "Near Frascati", sub: "Italy · 3 km from the town centre" });
    const far = describePoint(index, 41.2, 13.4);
    expect(far.title).toMatch(/^\d+ km from (Rome|Frascati|Naples)$/);
    expect(far.sub).toBe("Italy");
    expect(describePoint(index, 0, -30)).toEqual({ title: "Far from any town", sub: "No town in the index within 150 km" });
    // Before the index has loaded it claims nothing but the coordinates.
    expect(describePoint(null, 0, -30)).toEqual({ title: "0.00° N 30.00° W", sub: "" });
  });
});
