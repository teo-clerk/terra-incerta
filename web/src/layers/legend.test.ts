import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { isLegends, isRegistry } from "../lib/data";
import type { Layer, LayerRegistry, LegendsFile } from "../lib/types";
import { legendViews, paletteOf, MAX_STOPS } from "./legend";

const here = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => JSON.parse(readFileSync(join(here, "..", "..", "public", "data", name), "utf8"));
const legends: LegendsFile = read("legends.json");
const registry: LayerRegistry = read("layers.json");
const layer = (id: string) => registry.layers.find((l) => l.id === id) as Layer;

describe("the published legend and layer files", () => {
  it("pass their guards, and a broken colour is rejected", () => {
    expect(isLegends(legends)).toBe(true);
    expect(isRegistry(registry)).toBe(true);
    const name = Object.keys(legends.colormaps)[0];
    const broken = { ...legends, colormaps: { [name]: { url: "", maps: [{ title: "x", units: "", entries: [{ rgb: [300, 0, 0], label: "a" }] }] } } };
    expect(isLegends(broken)).toBe(false);
  });
});

describe("a legend says how to read the colours", () => {
  it("a colormap becomes a ramp with its title, units and end labels, thinned to a gradient", () => {
    const [sst] = legendViews(layer("sea_temperature").legend, legends)!;
    expect(sst.kind).toBe("ramp");
    if (sst.kind !== "ramp") return;
    expect(sst.title).toBe("Sea Surface Temperature");
    expect(sst.units).toBe("°C");
    expect([sst.minLabel, sst.maxLabel]).toEqual(["< 0.00", "≥ 32.00"]);
    expect(sst.stops.length).toBeLessThanOrEqual(MAX_STOPS);
    expect(sst.gradient).toMatch(/^linear-gradient\(to right, rgb\(/);
  });
  it("rain and snow are two ramps; a class table is a list of swatches", () => {
    expect(legendViews(layer("rain_rate").legend, legends)!.map((v) => v.title)).toEqual(["Rain Rate", "Snow Rate"]);
    const [classes] = legendViews(layer("worldcover_2021").legend, legends)!;
    expect(classes.kind === "classes" && classes.classes.length).toBe(11);
  });
  it("a missing colormap gives no legend rather than a wrong one", () => {
    expect(legendViews({ type: "colormap", colormap: "Nope", classes: [], gaps: null, typical: false }, legends)).toBeNull();
  });
});

describe("a palette is what a pixel is read against", () => {
  it("joins every visible entry of every map, labelled with its map's units", () => {
    const palette = paletteOf(layer("rain_rate").legend, legends)!;
    expect(palette.length).toBe(220);
    expect(palette[0]).toMatchObject({ map: "Rain Rate", units: "mm/hr" });
  });
  it("a false-colour key is never used to read pixels", () => {
    expect(paletteOf(layer("viirs_false_colour").legend, legends)).toBeNull();
    expect(paletteOf(layer("viirs_fires").legend, legends)![0]).toMatchObject({ rgb: [240, 40, 40] });
  });
});
