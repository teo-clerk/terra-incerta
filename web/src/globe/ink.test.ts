import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { channels, INK } from "./ink";

const tokens = readFileSync(join("src", "styles", "tokens.css"), "utf8");
const token = (name: string) => new RegExp(`${name}:\\s*(#[0-9a-f]{6});`, "i").exec(tokens)?.[1].toLowerCase();

describe("the globe's inks", () => {
  it("are the stylesheet's colours, so the scene and the panels change together", () => {
    expect(INK.optical).toBe(token("--ink-optical"));
    expect(INK.label).toBe(token("--label"));
    expect(INK.label2).toBe(token("--label-2"));
    expect(INK.halo).toBe(token("--surface"));
  });

  it("turns a hex ink into the channels a canvas colour string takes", () => {
    expect(channels("#ffc72c")).toBe("255, 199, 44");
    expect(channels("#F3F0E7")).toBe("243, 240, 231");
    expect(() => channels("#fff")).toThrow();
    expect(() => channels("tomato")).toThrow();
  });
});
