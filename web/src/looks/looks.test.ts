import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LOOKS, MEASURED_LOOKS, STYLED_LOOKS, lookById, lookForKey, lookKindWords, lookPlate, measuredPlate } from "./looks";

describe("the looks", () => {
  it("are four styled looks and one measured, each on its own number key, and 0 is the plain picture", () => {
    expect(LOOKS.map((l) => [l.key, l.id, l.kind])).toEqual([
      ["1", "thermal", "styled"], ["2", "nightVision", "styled"], ["3", "crt", "styled"], ["4", "noir", "styled"],
      ["5", "thermalMeasured", "measured"],
    ]);
    expect(lookForKey("0")).toBeNull();
    expect(lookForKey("2")).toBe("nightVision");
    expect(lookForKey("5")).toBe("thermalMeasured");
    expect(lookForKey("9")).toBeUndefined();
    expect(lookForKey("a")).toBeUndefined();
  });

  it("styled looks each say they are a styled picture, and none claims to measure anything", () => {
    for (const look of STYLED_LOOKS) {
      expect(look.caption).toMatch(/^Styled picture: /);
      expect(look.caption).not.toMatch(/°|kelvin|measured/i);
    }
    expect(lookById("thermal")?.caption).toMatch(/brightness, not temperature/);
    expect(lookById("nope")).toBeUndefined();
  });

  it("the measured look names its instrument and the registry layer that holds its numbers", () => {
    const [thermal] = MEASURED_LOOKS;
    expect(thermal.name).toBe("Thermal, measured");
    expect(thermal.caption).toMatch(/^Measured by VIIRS on NOAA-20: /);
    const registry = JSON.parse(readFileSync("public/data/layers.json", "utf8")) as { layers: { id: string; legend: { type: string } | null }[] };
    expect(registry.layers.find((l) => l.id === thermal.layer)?.legend?.type).toBe("colormap");
  });
});

const styled = (id: string) => STYLED_LOOKS.find((l) => l.id === id)!;

describe("a look's kind in a few words, where its plate does not fit", () => {
  it("says a styled look changes the colours, and names the measured look's instrument", () => {
    for (const look of STYLED_LOOKS) expect(lookKindWords(look)).toBe("Styled picture: its colours are changed");
    expect(lookKindWords(MEASURED_LOOKS[0])).toBe("Measured by VIIRS on NOAA-20");
  });
});

describe("the plate while a styled look is on", () => {
  it("names the look and how to turn it off, and says the keys no longer apply only when a key is drawn", () => {
    const noir = styled("noir");
    const plain = lookPlate(noir, false);
    expect(plain).toBe(`${noir.caption}. Press 0 on the globe, or choose None, to turn it off.`);
    expect(plain).not.toMatch(/key/i);
    expect(lookPlate(noir, true)).toMatch(/colours are changed, so the keys below describe the picture without it/);
  });

  it("points a styled look to its measured counterpart where there is one", () => {
    const thermal = styled("thermal");
    expect(lookPlate(thermal, false)).toBe(`${thermal.caption}. For heat measured by VIIRS, press 5. Press 0 on the globe, or choose None, to turn it off.`);
    expect(lookPlate(styled("nightVision"), false)).toMatch(/\. For lights measured by VIIRS \(2016\), City lights at night is in the Layers list\. Press 0/);
  });
});

describe("the plate while the measured look is on", () => {
  const thermal = MEASURED_LOOKS[0];
  it("says what was measured and on which day, and that the key below reads it", () => {
    expect(measuredPlate(thermal, "2026-11-21", false)).toBe(
      `${thermal.caption}, on 21 Nov 2026. The key below reads it in kelvin. Press 0 on the globe, or choose None, to turn it off.`);
  });
  it("does not promise a picture while its tiles are failing, nor a day it does not know", () => {
    const failing = measuredPlate(thermal, null, true);
    expect(failing).toBe(`${thermal.caption}. Its tiles are failing to load, so what shows may be incomplete or missing. Press 0 on the globe, or choose None, to turn it off.`);
    expect(failing).not.toMatch(/reads it/);
  });
});

describe("the looks' shaders", () => {
  it("use only line comments: Cesium 1.146's comment stripper throws on a one-line /** */ block, which stops the globe", async () => {
    const shaders = await Promise.all(["crt", "nightVision", "noir", "thermal"].map((n) => import(`./shaders/${n}.ts`)));
    for (const module of shaders) {
      for (const source of Object.values(module) as string[]) expect(source).not.toMatch(/\/\*/);
    }
  });
});
