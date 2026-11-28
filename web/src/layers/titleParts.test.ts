import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { titleParts } from "./titleParts";

describe("titleParts", () => {
  it("splits a title at its trailing bracket, which keeps its leading space", () => {
    expect(titleParts("Fires and hot spots (NASA VIIRS, 375 m)")).toEqual({ name: "Fires and hot spots", more: " (NASA VIIRS, 375 m)" });
  });

  it("gives back exactly the title when the parts are joined", () => {
    const titles = ["Heat in thermal infrared (NASA VIIRS brightness temperature, 375 m)", "Names, borders and coastlines", "Wind at 10 m"];
    for (const title of titles) {
      const { name, more } = titleParts(title);
      expect(name + more).toBe(title);
    }
  });

  it("gives back exactly every registry title, so no switch's name changes", () => {
    const layers = (JSON.parse(readFileSync("public/data/layers.json", "utf8")) as { layers: { title: string }[] }).layers;
    expect(layers.length).toBeGreaterThan(0);
    for (const { title } of layers) {
      const { name, more } = titleParts(title);
      expect(name + more, title).toBe(title);
      expect(name.trim(), title).not.toBe("");
    }
  });

  it("leaves a title with no bracket whole", () => {
    expect(titleParts("Clouds every 10 minutes, GOES-West's disc")).toEqual({ name: "Clouds every 10 minutes, GOES-West's disc", more: "" });
  });

  it("leaves a bracket in the middle of a title where it is", () => {
    expect(titleParts("Rain (and snow) every half hour")).toEqual({ name: "Rain (and snow) every half hour", more: "" });
  });

  it("does not split a nested bracket", () => {
    expect(titleParts("Clouds (GOES (East))")).toEqual({ name: "Clouds (GOES (East))", more: "" });
  });

  it("does not leave the name empty when the title is only a bracket", () => {
    expect(titleParts("(reference map)")).toEqual({ name: "(reference map)", more: "" });
  });
});
