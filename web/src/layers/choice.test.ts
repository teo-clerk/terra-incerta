import { describe, expect, it } from "vitest";
import { drawnSwitches, endsHold, exclusiveGroup, keyLayerOf, listed, partsOf, switchOf, withToggle } from "./choice";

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

describe("a layer held on by the console's measured look", () => {
  const chosen = { s2: true, true: true, false: false, sst: true, fires: false, names: true };
  it("is drawn on, with its group's others off, while the visitor's own switches stay as they were", () => {
    expect(drawnSwitches(LAYERS, chosen, "fires")).toEqual({ ...chosen, sst: false, fires: true });
    expect(drawnSwitches(LAYERS, chosen, null)).toBe(chosen);
    expect(chosen.sst).toBe(true);
  });
  it("gives way when another of its group is switched on, and only then", () => {
    expect(endsHold(LAYERS, "fires", "sst", true)).toBe(true);
    expect(endsHold(LAYERS, "fires", "sst", false)).toBe(false);
    expect(endsHold(LAYERS, "fires", "fires", true)).toBe(false);
    expect(endsHold(LAYERS, "fires", "false", true)).toBe(false);
    expect(endsHold(LAYERS, null, "sst", true)).toBe(false);
  });
});

describe("a layer drawn as part of another", () => {
  const whole = { id: "clouds_east", category: "overlay", tiles: { temporal: "subdaily" }, legend: {}, part_of: null };
  const west = { ...whole, id: "clouds_west", part_of: "clouds_east" };
  const asia = { ...whole, id: "clouds_asia", part_of: "clouds_east" };
  const rain = { ...whole, id: "rain", tiles: { temporal: "daily" } };
  const all = [whole, west, asia, rain];

  it("is switched and faded by its whole's switch", () => {
    expect(switchOf(west)).toBe("clouds_east");
    expect(switchOf(whole)).toBe("clouds_east");
  });
  it("is not listed on its own, and its whole knows its parts", () => {
    expect(listed(all).map((l) => l.id)).toEqual(["clouds_east", "rain"]);
    expect(partsOf(all, "clouds_east").map((l) => l.id)).toEqual(["clouds_west", "clouds_asia"]);
    expect(partsOf(all, "rain")).toEqual([]);
  });
  it("never shows a key of its own: the whole's key stands for all of it", () => {
    expect(keyLayerOf(all, { clouds_east: true })?.id).toBe("clouds_east");
    expect(keyLayerOf(all, { clouds_west: true })).toBeNull();
  });
});

describe("the layers a story shows", () => {
  const chosen = { s2: true, true: true, false: false, sst: true, fires: false, names: true };
  it("are drawn on, with only the story's overlays, while the visitor's own switches stay as they were", () => {
    expect(drawnSwitches(LAYERS, chosen, null, ["fires"])).toEqual({ ...chosen, sst: false, fires: true });
    expect(chosen).toEqual({ s2: true, true: true, false: false, sst: true, fires: false, names: true });
  });
  it("hide the visitor's overlay even when the story names none, and keep their base picture unless it names one", () => {
    expect(drawnSwitches(LAYERS, chosen, null, ["false"])).toEqual({ ...chosen, sst: false, true: false, false: true });
    expect(drawnSwitches(LAYERS, chosen, null, ["names"])).toEqual({ ...chosen, sst: false });
  });
  it("draw over the measured look's hold, and with no story the hold is as before", () => {
    expect(drawnSwitches(LAYERS, chosen, "fires", ["sst"])).toEqual({ ...chosen, sst: true, fires: false });
    expect(drawnSwitches(LAYERS, chosen, "fires", null)).toEqual(drawnSwitches(LAYERS, chosen, "fires"));
    expect(drawnSwitches(LAYERS, chosen, null, null)).toBe(chosen);
  });
  it("set the visitor's overlays aside for a chapter that names no row, as for one that does", () => {
    expect(drawnSwitches(LAYERS, chosen, null, [])).toEqual({ ...chosen, sst: false });
    expect(drawnSwitches(LAYERS, chosen, "fires", [])).toEqual({ ...chosen, sst: false, fires: false });
  });
});
