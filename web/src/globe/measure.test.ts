import { describe, expect, it } from "vitest";
import { createMeasure } from "./measure";

describe("text widths for laying out the globe's labels", () => {
  it("asks the canvas for the width in the label's own font, once per text and font", () => {
    const asked: string[] = [];
    const context = { font: "", measureText: (text: string) => { asked.push(`${context.font}|${text}`); return { width: text.length * 7 }; } };
    const measure = createMeasure(() => context);
    expect(measure("Sentinel-2C", "600 12px 'Inter Variable'")).toBe(77);
    expect(measure("Sentinel-2C", "600 12px 'Inter Variable'")).toBe(77);
    expect(measure("Terra", "700 15px 'Inter Variable'")).toBe(35);
    expect(asked).toEqual(["600 12px 'Inter Variable'|Sentinel-2C", "700 15px 'Inter Variable'|Terra"]);
  });

  it("estimates from the font size where there is no canvas, so a layout never collapses to nothing", () => {
    const measure = createMeasure(() => null);
    expect(measure("ABCDEFGHIJ", "600 12px 'Inter Variable'")).toBeCloseTo(10 * 12 * 0.6, 5);
    expect(measure("", "600 12px 'Inter Variable'")).toBe(0);
    expect(measure("ABC", "bold sans-serif")).toBeGreaterThan(0);
  });

  it("forgets old widths rather than growing without end", () => {
    let calls = 0;
    const context = { font: "", measureText: (text: string) => { calls += 1; return { width: text.length }; } };
    const measure = createMeasure(() => context, 3);
    for (const t of ["a", "b", "c", "d"]) measure(t, "12px x");
    measure("a", "12px x");
    expect(calls).toBe(5);
  });
});
