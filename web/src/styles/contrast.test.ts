import { describe, expect, it } from "vitest";
import { contrastRatio, over, parseColour, relativeLuminance } from "./contrast";

describe("colour contrast, as WCAG 2 measures it", () => {
  it("reads hex and rgba colours, with their opacity", () => {
    expect(parseColour("#fff")).toEqual({ rgb: [255, 255, 255], alpha: 1 });
    expect(parseColour("#1c1c1e")).toEqual({ rgb: [28, 28, 30], alpha: 1 });
    expect(parseColour("rgba(12, 12, 20, 0.72)")).toEqual({ rgb: [12, 12, 20], alpha: 0.72 });
    expect(parseColour("rgb(0 113 227)")).toEqual({ rgb: [0, 113, 227], alpha: 1 });
    expect(parseColour("rgb(255 255 255 / 68%)")).toEqual({ rgb: [255, 255, 255], alpha: 0.68 });
    expect(parseColour("tomato")).toBeNull();
    expect(parseColour("#12345")).toBeNull();
  });

  it("gives black and white their full 21:1, and a colour against itself 1:1", () => {
    expect(relativeLuminance([0, 0, 0])).toBe(0);
    expect(relativeLuminance([255, 255, 255])).toBe(1);
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 10);
    expect(contrastRatio([255, 255, 255], [0, 0, 0])).toBeCloseTo(21, 10);
    expect(contrastRatio([118, 118, 118], [118, 118, 118])).toBe(1);
  });

  it("puts the 4.5:1 line between #767676 and #777777 on white, as WCAG's own examples do", () => {
    expect(contrastRatio([118, 118, 118], [255, 255, 255])).toBeGreaterThan(4.5);
    expect(contrastRatio([119, 119, 119], [255, 255, 255])).toBeLessThan(4.5);
  });

  it("lays a see-through colour over what is behind it before measuring", () => {
    expect(over([0, 0, 0], 0.5, [255, 255, 255])).toEqual([127.5, 127.5, 127.5]);
    expect(over([10, 20, 30], 1, [255, 255, 255])).toEqual([10, 20, 30]);
    expect(over([10, 20, 30], 0, [255, 255, 255])).toEqual([255, 255, 255]);
  });
});
