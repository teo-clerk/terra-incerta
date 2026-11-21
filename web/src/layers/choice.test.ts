import { describe, expect, it } from "vitest";
import { exclusiveGroup, keyLayerOf, withToggle } from "./choice";

const L = (id: string, category: "base" | "overlay" | "map" | "night", temporal: "static" | "daily" = "static") =>
  ({ id, category, tiles: { temporal } });
const LAYERS = [L("s2", "base"), L("true", "base", "daily"), L("false", "base", "daily"), L("sst", "overlay", "daily"),
  L("fires", "overlay", "daily"), L("names", "map")];

describe("one daily picture and one overlay at a time", () => {
  it("groups daily pictures together and overlays together; the rest are free", () => {
    expect(exclusiveGroup(LAYERS[1])).toBe("daily-base");
    expect(exclusiveGroup(LAYERS[3])).toBe("overlay");
    expect(exclusiveGroup(LAYERS[0])).toBeNull();
    expect(exclusiveGroup(LAYERS[5])).toBeNull();
  });
  it("switching one on switches its group's others off, and leaves everything else alone", () => {
    const before = { s2: true, true: true, false: false, sst: true, fires: false, names: true };
    expect(withToggle(LAYERS, before, "fires", true)).toEqual({ ...before, sst: false, fires: true });
    expect(withToggle(LAYERS, before, "false", true)).toEqual({ ...before, true: false, false: true });
    expect(withToggle(LAYERS, before, "names", false)).toEqual({ ...before, names: false });
    expect(before.sst).toBe(true);
  });
  it("switching one off leaves the group empty rather than guessing a replacement", () => {
    const before = { s2: true, true: true, false: false, sst: true, fires: false, names: true };
    expect(withToggle(LAYERS, before, "sst", false)).toEqual({ ...before, sst: false });
  });
});

describe("the key shown on the globe", () => {
  const keyed = [
    { ...L("false", "base", "daily"), legend: {} }, { ...L("true", "base", "daily"), legend: null },
    { ...L("sst", "overlay", "daily"), legend: {} }, { ...L("names", "map"), legend: null },
  ];
  it("is the overlay's when one is on, else a keyed picture's, else none", () => {
    expect(keyLayerOf(keyed, { false: true, sst: true })?.id).toBe("sst");
    expect(keyLayerOf(keyed, { false: true, sst: false })?.id).toBe("false");
    expect(keyLayerOf(keyed, { true: true, names: true })).toBeNull();
    expect(keyLayerOf(keyed, { false: true }, (l) => l.id !== "false")).toBeNull();
  });
});
