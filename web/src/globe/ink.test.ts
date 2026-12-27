import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { over, parseColour } from "../styles/contrast";
import { CATALOGUE_KEYS } from "../catalogue/tally";
import { CATALOGUE_INK, channels, EVENT_INK, FAMILY_INK, FONT, INK } from "./ink";

const tokens = readFileSync(join("src", "styles", "tokens.css"), "utf8");
const token = (name: string) => new RegExp(`${name}:\\s*([^;]+);`).exec(tokens)?.[1].trim();
const hex = (rgb: readonly number[]) => `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
/** A see-through text token as the solid colour it makes over black space: the canvas takes only solid hex. */
const overSpace = (name: string) => { const c = parseColour(token(name) ?? "")!; return hex(over(c.rgb, c.alpha, [0, 0, 0])); };

describe("the globe's inks", () => {
  it("are the stylesheet's colours, so the scene and the panels change together", () => {
    expect(INK.optical).toBe(token("--ink-optical"));
    expect(INK.radar).toBe(token("--ink-radar"));
    expect(INK.label).toBe(token("--label"));
    expect(INK.halo).toBe(token("--backdrop"));
    expect(INK.label2).toBe(overSpace("--label-2"));
    expect(INK.idle).toBe(overSpace("--label-3"));
  });

  it("draw every label in the page's own face", () => {
    for (const font of Object.values(FONT)) expect(font).toMatch(/^\d{3} \d+px 'Inter Variable', /);
  });

  it("turns a hex ink into the channels a canvas colour string takes", () => {
    expect(channels("#ffc72c")).toBe("255, 199, 44");
    expect(channels("#F3F0E7")).toBe("243, 240, 231");
    expect(() => channels("#fff")).toThrow();
    expect(() => channels("tomato")).toThrow();
  });

  it("give the flood extents a blue no other mark wears", () => {
    const others = Object.entries({ ...INK, ...EVENT_INK, ...FAMILY_INK, ...CATALOGUE_INK }).filter(([key]) => key !== "flood").map(([, c]) => c.toLowerCase());
    expect(FAMILY_INK.flood).toMatch(/^#[0-9a-f]{6}$/);
    expect(others).not.toContain(FAMILY_INK.flood);
  });

  it("give every catalogue class its own ink, none of them the fleet's or an event's", () => {
    const inks = CATALOGUE_KEYS.map((k) => CATALOGUE_INK[k].toLowerCase());
    expect(new Set(inks).size).toBe(CATALOGUE_KEYS.length);
    const taken = [...Object.values(INK), ...Object.values(EVENT_INK), ...Object.values(FAMILY_INK)].map((c) => c.toLowerCase());
    for (const ink of inks) {
      expect(ink).toMatch(/^#[0-9a-f]{6}$/);
      expect(taken).not.toContain(ink);
    }
  });
});

