import { describe, expect, it } from "vitest";
import { CLASS_NAMES, CLASS_ORDER, classOf, groupsOf } from "./classes";

describe("a catalogue object's class, from the CelesTrak groups it came in", () => {
  it("takes the strongest group: stations, navigation, weather, Earth observation, science, the belt, bright", () => {
    expect(classOf(["stations", "visual"])).toBe("stations");
    expect(classOf(["galileo"])).toBe("navigation");
    for (const g of ["gps-ops", "glo-ops", "beidou"]) expect(classOf([g])).toBe("navigation");
    expect(classOf(["weather", "geo"])).toBe("weather");
    for (const g of ["resource", "sar", "planet"]) expect(classOf([g, "visual"])).toBe("observation");
    expect(classOf(["science", "geo"])).toBe("science");
    expect(classOf(["geo"])).toBe("geostationary");
    expect(classOf(["visual"])).toBe("bright");
  });

  it("has no class for groups it does not know, or none", () => {
    expect(classOf([])).toBeNull();
    expect(classOf(["starlink"])).toBeNull();
    expect(classOf(["nonsense"])).toBeNull();
  });

  it("reads the groups from the file's bit field against the file's own list of group names", () => {
    const names = ["stations", "visual", "geo"];
    expect(groupsOf(0b101, names)).toEqual(["stations", "geo"]);
    expect(groupsOf(0, names)).toEqual([]);
    // A bit past the list names no group.
    expect(groupsOf(0b1000, names)).toEqual([]);
  });

  it("names every class, in legend order", () => {
    expect(CLASS_ORDER).toEqual(["stations", "navigation", "weather", "observation", "science", "geostationary", "bright"]);
    for (const c of CLASS_ORDER) expect(CLASS_NAMES[c]).toMatch(/^[A-Z][a-z ]+$/);
  });
});
