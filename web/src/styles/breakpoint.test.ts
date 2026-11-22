// The one-sheet layout (phones and portrait tablets: the card and the drawer rise as one bottom sheet) is decided in
// two places: the stylesheets lay it out, and globe/flight.ts frames flights for it. They must agree, or a flight
// lifts a place above a sheet that is not there, or leaves it under one that is.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CARD_MAX_PX, ONE_SHEET_QUERY } from "../globe/flight";

const read = (name: string) => readFileSync(join("src", "styles", name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const widths = (css: string) => [...css.matchAll(/@media \(max-width: (\d+)px\)/g)].map((m) => Number(m[1]));
const oneSheet = Number(/^\(max-width: (\d+)px\)$/.exec(ONE_SHEET_QUERY)?.[1]);

describe("the one-sheet breakpoint", () => {
  it("is a plain max-width query", () => {
    expect(oneSheet).toBeGreaterThan(0);
  });
  it("is the width at which the stylesheets switch to one bottom sheet", () => {
    // narrow.css opens its phone block with the sheet's height; globe.css moves the divider's grip above the sheet.
    const narrow = read("narrow.css");
    const sheetBlock = narrow.slice(0, narrow.indexOf("--sheet-h"));
    expect(widths(sheetBlock).at(-1)).toBe(oneSheet);
    expect(widths(read("globe.css"))).toContain(oneSheet);
    expect(widths(read("globe.css")).filter((w) => w !== oneSheet && w >= 700 && w <= 900)).toEqual([]);
  });
  it("leaves room beside the card for the search column above it: 380 + 410 px and three gutters", () => {
    expect(oneSheet).toBeGreaterThanOrEqual(380 + 410 + 3 * 16);
  });
  it("frames flights for a card as wide as the stylesheet draws it, before the card is drawn", () => {
    const globe = read("globe.css");
    expect(globe).toContain(`--card-w: min(${CARD_MAX_PX}px, calc(100% - 2 * var(--gutter)));`);
    expect(read("card.css")).toMatch(/\.card \{[^}]*right: var\(--gutter\)[^}]*width: var\(--card-w\)/);
  });
});
