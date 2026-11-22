import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Layer, LegendsFile } from "../lib/types";
import { paletteOf, type PaletteEntry } from "./legend";
import { inBand, readingOf, tileBox, tilePixel, valueTileUrl } from "./value";

const SST: PaletteEntry[] = [
  { rgb: [43, 0, 26], label: "< 0.00", map: "Sea Surface Temperature", units: "°C" },
  { rgb: [200, 120, 40], label: "18.00–18.15", map: "Sea Surface Temperature", units: "°C" },
];
const RAIN: PaletteEntry[] = [
  { rgb: [10, 200, 10], label: "0.1–0.11", map: "Rain Rate", units: "mm/hr" },
  { rgb: [177, 250, 238], label: "0.1–0.11", map: "Snow Rate", units: "mm/hr" },
];
const GAPS = "No reading: land, or sea ice.";

describe("which tile and pixel hold a point", () => {
  it("finds the pixel at the layer's deepest zoom", () => {
    expect(tilePixel(0, 0, 1)).toEqual({ z: 1, x: 1, y: 1, col: 0, row: 0 });
    expect(tilePixel(0, -0.0001, 1)).toMatchObject({ x: 0, col: 255 });
  });
  it("clamps the bottom row at the projection's southern limit and keeps the last column before 180°", () => {
    expect(tilePixel(-85.0511, 0, 2)).toMatchObject({ y: 3, row: 255 });
    expect(tilePixel(0, 179.9999, 2)).toMatchObject({ x: 3, col: 255 });
  });
  it("wraps the antimeridian onto the first tile column, not past the last", () => {
    expect(tilePixel(10, 180, 3)).toMatchObject({ x: 0, col: 0 });
    expect(tilePixel(10, -180, 3)).toMatchObject({ x: 0, col: 0 });
  });
  it("has no pixel beyond the Web Mercator square (above 85.05°)", () => {
    expect(tilePixel(86, 10, 5)).toBeNull();
    expect(tilePixel(-89, 10, 5)).toBeNull();
    expect(tilePixel(85, 10, 5)).not.toBeNull();
  });
  it("gives a tile's box in Web Mercator metres for a WMS request", () => {
    const box = tileBox(0, 0, 1);
    expect(box.west).toBeCloseTo(-20037508.34, 1);
    expect(box.north).toBeCloseTo(20037508.34, 1);
    expect(box.east).toBeCloseTo(0, 6);
    expect(box.south).toBeCloseTo(0, 6);
  });
  it("fills the date and the tile into an xyz or WMS template", () => {
    const xyz = { tiles: { url: "https://g/{date}/L7/{z}/{y}/{x}.png", type: "xyz" as const } };
    expect(valueTileUrl(xyz, "2026-11-11", { z: 7, x: 3, y: 2 })).toBe("https://g/2026-11-11/L7/7/2/3.png");
    const wms = { tiles: { url: "https://w?BBOX={westProjected},{southProjected},{eastProjected},{northProjected}&TIME={date}", type: "wms" as const } };
    expect(valueTileUrl(wms, "2026-11-11", { z: 1, x: 1, y: 0 })).toBe("https://w?BBOX=0,0,20037508.342789244,20037508.342789244&TIME=2026-11-11");
  });
});

describe("reading a pixel against the key", () => {
  it("names the bin of an exact colour, and abstains on a near miss rather than take a neighbouring bin", () => {
    expect(readingOf([200, 120, 40, 255], SST, GAPS)).toEqual({ kind: "value", text: "18.00–18.15 °C" });
    expect(readingOf([201, 120, 40, 255], SST, GAPS).kind).toBe("unmatched");
  });
  it("names the quantity of a unitless index, so a bare number is never shown", () => {
    const ndsi: PaletteEntry[] = [{ rgb: [240, 240, 129], label: "42", map: "Normalized Difference Snow Index", units: "" }];
    expect(readingOf([240, 240, 129, 255], ndsi, GAPS)).toEqual({ kind: "value", text: "Normalized Difference Snow Index: 42" });
    const cls: PaletteEntry[] = [{ rgb: [240, 40, 40], label: "Hot spot", map: "", units: "" }];
    expect(readingOf([240, 40, 40, 255], cls, GAPS)).toEqual({ kind: "value", text: "Hot spot" });
  });
  it("abstains on a transparent pixel with the layer's own reason", () => {
    expect(readingOf([0, 0, 0, 0], SST, GAPS)).toEqual({ kind: "gap", text: GAPS });
  });
  it("abstains on a colour that is not in the key instead of guessing the nearest", () => {
    expect(readingOf([150, 150, 150, 255], SST, GAPS).kind).toBe("unmatched");
  });
  it("says which map a colour belongs to when a layer has two (rain and snow)", () => {
    expect(readingOf([177, 250, 238, 255], RAIN, GAPS)).toEqual({ kind: "value", text: "Snow Rate 0.1–0.11 mm/hr" });
  });
});

describe("the measured thermal look's numbers", () => {
  // The published file: VIIRS band I5's 255 colours, 180 to 340 K, each a 0.6 to 0.7 K bin open on the left.
  const legends = JSON.parse(readFileSync("public/data/legends.json", "utf8")) as LegendsFile;
  const registry = JSON.parse(readFileSync("public/data/layers.json", "utf8")) as { layers: Layer[] };
  const spec = registry.layers.find((l) => l.id === "viirs_brightness_temperature")!.legend!;
  const gaps = spec.gaps!;
  const palette = paletteOf(spec, legends)!;

  it("reads a pixel in kelvin, from the colormap's own bins, every colour once", () => {
    expect(palette).toHaveLength(255);
    expect(new Set(palette.map((p) => p.rgb.join())).size).toBe(255);
    expect(readingOf([0, 0, 22, 255], palette, gaps)).toEqual({ kind: "value", text: "180.0–180.6 K" });
    expect(readingOf([255, 255, 255, 255], palette, gaps)).toEqual({ kind: "value", text: "339.3–340.0 K" });
  });

  it("abstains where there was no daytime pass, and on a colour that is not in the key", () => {
    expect(readingOf([0, 0, 0, 0], palette, gaps)).toEqual({ kind: "gap", text: gaps });
    expect(readingOf([1, 2, 28, 255], palette, gaps).kind).toBe("unmatched");
  });
});

describe("a frame layer's tile for the value under the cursor", () => {
  it("fills {time} with the frame, as the globe asked for it", () => {
    const frames = { tiles: { type: "xyz", url: "https://g/{time}/L6/{z}/{y}/{x}.png" } };
    expect(valueTileUrl(frames, "2026-11-22T13:30:00Z", { z: 6, x: 10, y: 20 })).toBe("https://g/2026-11-22T13:30:00Z/L6/6/20/10.png");
  });
});

describe("a disc drawn between two longitudes", () => {
  it("is read only where it is drawn, its west edge included", () => {
    expect(inBand({ tiles: { lon_band: [-106, 50] } }, -106)).toBe(true);
    expect(inBand({ tiles: { lon_band: [-106, 50] } }, -120)).toBe(false);
    expect(inBand({ tiles: { lon_band: [50, 180] } }, 180)).toBe(true);
    expect(inBand({ tiles: { lon_band: [-180, -106] } }, -180)).toBe(true);
    expect(inBand({ tiles: {} }, 12)).toBe(true);
  });
});
