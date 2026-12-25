// Every row of the Layers drawer has a small picture that ships with the site, within its size budget, so a new layer
// cannot ship without one (docs/plans/2026-11-layer-picker.md, stage 1).

import { openSync, readFileSync, readSync, closeSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Layer } from "../lib/types";
import { listed } from "./choice";

/** The rows written by hand rather than from the registry; their switches are `layer-<id>` too. */
const HAND_WRITTEN = ["sky", "wind", "ships", "aircraft", "gnss", "cameras"];
/** The street map's and the close-up detail's pictures are drawings, not photographs of the globe (their tiles may not
 * be kept). */
const DRAWINGS = new Set(["osm_reference", "esri_world_imagery"]);
const EACH_BYTES = 12_000;
/** Smaller than any real picture: a file this small is a failed or empty capture. */
const LEAST_BYTES = 400;
const JPEG_START = [0xff, 0xd8, 0xff];
const ALL_BYTES = 250_000;

const registry = JSON.parse(readFileSync("public/data/layers.json", "utf8")) as { layers: Layer[] };
const index = JSON.parse(readFileSync("src/layers/thumbs.json", "utf8")) as { made: string; pictures: Record<string, string> };
const rows = [...listed(registry.layers).map((l) => l.id), ...HAND_WRITTEN];
const bytesOf = (path: string) => statSync(join("public", path)).size;
function firstBytes(path: string, count: number): number[] {
  const file = openSync(join("public", path), "r");
  try {
    const head = Buffer.alloc(count);
    readSync(file, head, 0, count, 0);
    return [...head];
  } finally {
    closeSync(file);
  }
}

describe("the Layers drawer's small pictures", () => {
  it("has one for every row, and none for a row that does not exist", () => {
    expect(Object.keys(index.pictures).sort()).toEqual([...rows].sort());
  });

  it("keeps each row's file on this site, under data/thumbs/, named after its row", () => {
    for (const [id, path] of Object.entries(index.pictures)) {
      expect(path, id).toBe(`data/thumbs/${id}.${DRAWINGS.has(id) ? "svg" : "jpg"}`);
    }
  });

  it("holds a real JPEG for every photographed row, and a drawing for those whose tiles may not be kept", () => {
    for (const [id, path] of Object.entries(index.pictures)) {
      if (DRAWINGS.has(id)) expect(readFileSync(join("public", path), "utf8"), id).toMatch(/^<svg[\s>]/);
      else expect(firstBytes(path, JPEG_START.length), id).toEqual(JPEG_START);
    }
  });

  it("keeps each picture under 12 kB and all of them under 250 kB", () => {
    const sizes = Object.values(index.pictures).map(bytesOf);
    for (const size of sizes) {
      expect(size).toBeLessThan(EACH_BYTES);
      expect(size).toBeGreaterThan(LEAST_BYTES);
    }
    expect(sizes.reduce((a, b) => a + b, 0)).toBeLessThan(ALL_BYTES);
  });

  it("names the day they were made", () => {
    expect(index.made).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
