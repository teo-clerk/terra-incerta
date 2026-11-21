import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { chooseLabels, decodeLine, eligible, isBasemap, MAX_LABELS, type LabelCandidate } from "./basemap";

const here = dirname(fileURLToPath(import.meta.url));
const shipped: unknown = JSON.parse(readFileSync(join(here, "..", "..", "public", "data", "basemap.json"), "utf8"));

describe("the shipped basemap", () => {
  it("passes its shape check, with borders, coastlines, countries and seas", () => {
    expect(isBasemap(shipped)).toBe(true);
    const b = shipped as { borders: unknown[]; coastlines: unknown[]; countries: unknown[]; seas: unknown[] };
    expect(b.borders.length).toBeGreaterThan(100);
    expect(b.countries.length).toBeGreaterThan(150);
    expect(b.seas.length).toBeGreaterThan(10);
  });
  it("rejects a malformed file", () => {
    expect(isBasemap({ ...(shipped as object), borders: [["x"]] })).toBe(false);
    expect(isBasemap({ ...(shipped as object), countries: [["Italy", 11, 44]] })).toBe(false);
    expect(isBasemap(null)).toBe(false);
  });
});

describe("decoding a delta-encoded line", () => {
  it("turns hundredths of a degree back into degrees", () => {
    expect(decodeLine([1235, 4200, 1, 1, -2, 0], 100)).toEqual([12.35, 42, 12.36, 42.01, 12.34, 42.01]);
  });
});

describe("which names are worth printing at a height", () => {
  it("from far away: oceans, the biggest countries and megacities only", () => {
    expect(eligible("sea", 1, 20_000)).toBe(true);
    expect(eligible("sea", 3, 20_000)).toBe(false);
    expect(eligible("country", 2, 12_000)).toBe(true);
    expect(eligible("country", 6, 12_000)).toBe(false);
    expect(eligible("city", 12_000_000, 12_000)).toBe(true);
    expect(eligible("city", 900_000, 12_000)).toBe(false);
  });
  it("close in: small towns, no ocean names, no country names", () => {
    expect(eligible("city", 20_000, 150)).toBe(true);
    expect(eligible("sea", 1, 150)).toBe(false);
    expect(eligible("country", 1, 150)).toBe(false);
  });
});

describe("laying names out without overlaps", () => {
  const c = (id: string, x: number, y: number, priority: number, w = 60): LabelCandidate =>
    ({ id, text: id, kind: "city", priority, x, y, w, h: 14 });
  it("keeps the higher-priority name where two would collide", () => {
    expect(chooseLabels([c("small", 100, 100, 2), c("big", 110, 102, 1)], 800, 600, [])).toEqual(["big"]);
  });
  it("keeps clear of boxes already taken (satellite labels, the place sign)", () => {
    expect(chooseLabels([c("a", 100, 100, 1)], 800, 600, [{ x: 70, y: 90, w: 60, h: 20 }])).toEqual([]);
  });
  it("drops names that would be cut by the window edge, and stops at the cap", () => {
    expect(chooseLabels([c("edge", 790, 100, 1)], 800, 600, [])).toEqual([]);
    const many = Array.from({ length: 200 }, (_, i) => c(`n${i}`, 40 + (i % 10) * 70, 20 + Math.floor(i / 10) * 25, i, 50));
    expect(chooseLabels(many, 800, 600, []).length).toBe(MAX_LABELS); // all 200 fit: the cap is what stops it
  });
});
