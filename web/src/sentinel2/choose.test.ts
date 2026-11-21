import { describe, expect, it } from "vitest";
import { byDay, choosePass, clearFraction, countClasses, coverage, joinPass, MAX_JOINED, regionSamples, type Sampled } from "./choose";
import { levelGrids, affineFrom } from "./grid";
import type { Scene } from "./stac";
import { utmFromEpsg } from "./utm";

const scene = (id: string, taken = "2026-11-01T10:00:00Z", datatake: string | null = "GS2C_20261031T100141_011246_N05.13") =>
  ({ id, taken: new Date(taken), datatake } as Scene);

/** A scene's mask at ten samples across the place, from a string: "." no pixels, "g" ground, "c" cloud, "u" unclassified. */
function sampled(s: Scene, classes: string): Sampled {
  const values = Uint8Array.from(classes, (ch) => ({ ".": 0, g: 4, c: 9, u: 7 })[ch] ?? 0);
  const c = countClasses(values);
  return { scene: s, values, coverage: coverage(c), clear: clearFraction(c), unclassified: 0 };
}

describe("judging a scene by its own cloud mask over the place, not the whole tile", () => {
  it("counts the scene classes and leaves nodata out of the clear share", () => {
    // 0 nodata, 4 vegetation, 9 cloud (high), 3 cloud shadow, 7 unclassified (counted clear), 2 cast shadow.
    const c = countClasses([0, 0, 4, 4, 4, 4, 9, 3, 7, 2]);
    expect(c.total).toBe(10);
    expect(c.nodata).toBe(2);
    expect(coverage(c)).toBeCloseTo(0.8);
    expect(clearFraction(c)).toBeCloseTo(5 / 8);
    expect(c.byClass[7]).toBe(1);
  });

  it("says nothing is clear when there is no data at all", () => {
    expect(clearFraction(countClasses([0, 0, 0]))).toBe(0);
  });

  it("takes a day's scene at least 80 % clear over at least half the place, and nothing when none is", () => {
    expect(choosePass([sampled(scene("clear"), "gggggggggc")], true)?.scenes.map((x) => x.id)).toEqual(["clear"]);
    expect(choosePass([sampled(scene("cloudy"), "ggggcccccc")], true)).toBeNull();
    expect(choosePass([sampled(scene("mostly off the tile"), "......gggg")], true)).toBeNull();
  });

  it("joins neighbouring tiles of one pass into one picture: the one covering most first, then the other where it has no pixels", () => {
    const east = sampled(scene("T33TTG"), "...ggggggg");
    const west = sampled(scene("T32TQM"), "ggggg.....");
    const picked = choosePass([west, east], true);
    expect(picked?.scenes.map((x) => x.id)).toEqual(["T33TTG", "T32TQM"]);
    expect(picked?.coverage).toBe(1);
    expect(picked?.clear).toBe(1);
  });

  it("lets the first tile with pixels decide a place, so a clear overlap never hides its cloud", () => {
    const first = sampled(scene("T33TTG"), "..ccgggggg");
    const second = sampled(scene("T32TQM"), "ggggg.....");
    // The overlap's cloud counts (0.8 clear), not the other tile's clear view of it (which would make 1).
    expect(choosePass([first, second], true)?.clear).toBeCloseTo(0.8);
  });

  it("leaves out a tile that decides nothing, and joins nothing across passes or for a fire's pair", () => {
    const whole = sampled(scene("T33TTG"), "gggggggggg");
    const inside = sampled(scene("T32TQM"), "gggg......");
    expect(choosePass([whole, inside], true)?.scenes.map((x) => x.id)).toEqual(["T33TTG"]);
    const other = sampled(scene("T32TQM", "2026-11-01T21:30:00Z", "GS2B_20261101T213001_049000_N05.13"), "gggg......");
    const half = sampled(scene("T33TTG"), "......gggg");
    expect(choosePass([half, other], true)).toBeNull(); // two half-views from two passes are not one picture
    const more = sampled(scene("T32TQM"), "gggggggg..");
    expect(choosePass([sampled(scene("T33TTG"), "...ggggggg"), more], false)?.scenes.map((x) => x.id)).toEqual(["T32TQM"]);
  });

  it("joins at most six tiles of one pass, the six covering most, however many a catalogue answer claims", () => {
    // Eight tiles, each with pixels at one sample of its own: only the first six ever decide.
    const tiles = Array.from({ length: 8 }, (_, k) => sampled(scene(`T${k}`), ".".repeat(k) + "g" + ".".repeat(9 - k)));
    const joined = joinPass(tiles);
    expect(joined.scenes).toHaveLength(MAX_JOINED);
    expect(MAX_JOINED).toBe(6);
    expect(joined.coverage).toBeCloseTo(0.6);
  });

  it("groups scenes by day, newest first", () => {
    const groups = byDay([scene("a", "2026-10-31T10:09:09Z"), scene("b", "2026-10-31T10:09:12Z"), scene("c", "2026-10-28T10:00:00Z")]);
    expect(groups.map((g) => g.map((s) => s.id))).toEqual([["a", "b"], ["c"]]);
  });

  it("samples the region on the scene-class grid, leaving points past the file's edge for the reader to call nodata", () => {
    const g = levelGrids(affineFrom([20, 0, 199980, 0, -20, 4700040])!, [[5490, 5490, 512], [2745, 2745, 256], [1373, 1373, 256], [687, 687, 256]])[3];
    // T33TTG ends near 12.72° E: this region runs past it.
    const pts = regionSamples({ west: 12.55, south: 41.75, east: 12.8, north: 41.95 }, utmFromEpsg(32633)!, g, 16);
    expect(pts.length).toBe(16 * 16 * 2);
    const cols = Array.from({ length: 16 }, (_, i) => pts[i * 2]);
    expect(cols).toEqual([...cols].sort((a, b) => a - b)); // eastward is rightward
    expect(cols[0]).toBeGreaterThan(0);
    expect(cols[15]).toBeGreaterThanOrEqual(g.width); // past the edge: nodata, never clamped onto the edge pixel
  });
});
