import { describe, expect, it } from "vitest";
import { LOOKS, lookById, lookForKey, lookPlate } from "./looks";

describe("the sensor looks", () => {
  it("are four, each on its own number key, and 0 is the plain picture", () => {
    expect(LOOKS.map((l) => [l.key, l.id])).toEqual([["1", "thermal"], ["2", "nightVision"], ["3", "crt"], ["4", "noir"]]);
    expect(lookForKey("0")).toBeNull();
    expect(lookForKey("2")).toBe("nightVision");
    expect(lookForKey("9")).toBeUndefined();
    expect(lookForKey("a")).toBeUndefined();
  });

  it("each say they are a styled picture, and none claims to measure anything", () => {
    for (const look of LOOKS) {
      expect(look.caption).toMatch(/^Styled picture: /);
      expect(look.caption).not.toMatch(/°|kelvin|measured/i);
    }
    expect(lookById("thermal")?.caption).toMatch(/brightness, not temperature/);
    expect(lookById("nope")).toBeUndefined();
  });
});

describe("the plate while a look is on", () => {
  it("names the look and how to turn it off, and says the keys no longer apply only when a key is drawn", () => {
    const thermal = lookById("thermal")!;
    const plain = lookPlate(thermal, false);
    expect(plain).toBe(`${thermal.caption}. Press 0 on the globe, or choose None, to turn it off.`);
    expect(plain).not.toMatch(/key/i);
    expect(lookPlate(thermal, true)).toMatch(/colours are changed, so the keys below describe the picture without it/);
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
