import { describe, expect, it } from "vitest";
import { assemble, cutPiece, PatchReader, windowSize } from "./patch";

/** A 3-sample, 8-bit file of 10 × 6 px in 4 px tiles; pixel (c, r) holds [c, r, 7] (and [0, 0, 0] at (9, 5)). */
const shape = { width: 10, height: 6, tileWidth: 4, tileHeight: 4, samples: 3 };
function tile(tx: number, ty: number): Uint8Array {
  const t = new Uint8Array(4 * 4 * 3);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const col = tx * 4 + c, row = ty * 4 + r;
      t.set(col === 9 && row === 5 ? [0, 0, 0] : [col, row, 7], (r * 4 + c) * 3);
    }
  }
  return t;
}

describe("cutting a window out of file tiles", () => {
  it("copies only the part of the window inside the tile, stopping at the file's edge", () => {
    const p = cutPiece(tile(2, 1), { key: "2,1", ...shape }, { col0: 7, row0: 3, col1: 12, row1: 9 })!;
    expect([p.col0, p.row0, p.cols, p.rows]).toEqual([8, 4, 2, 2]); // the tile's 4 px are cut to the file's 10 × 6
    expect(Array.from(p.data.slice(0, 3))).toEqual([8, 4, 7]);
    expect(Array.from(p.data.slice(9, 12))).toEqual([0, 0, 0]); // (9, 5)
  });

  it("gives nothing when the window misses the tile, and keeps 16-bit samples 16-bit", () => {
    expect(cutPiece(tile(0, 0), { key: "0,0", ...shape }, { col0: 5, row0: 0, col1: 8, row1: 3 })).toBeNull();
    const wide = cutPiece(new Uint16Array(16).fill(4000), { key: "0,0", ...shape, samples: 1 }, { col0: 1, row0: 1, col1: 2, row1: 1 })!;
    expect(wide.data).toBeInstanceOf(Uint16Array);
    expect(Array.from(wide.data)).toEqual([4000, 4000]);
  });
});

describe("laying pieces into one window", () => {
  const window = { col0: 2, row0: 2, col1: 6, row1: 5 };
  const pieces = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([tx, ty]) => cutPiece(tile(tx, ty), { key: `${tx},${ty}`, ...shape }, window)!);

  it("reads the same pixel the file holds, across the tiles it came from", () => {
    const patch = assemble(window, 3, 0, pieces, 1);
    expect(windowSize(window)).toEqual({ cols: 5, rows: 4 });
    const read = new PatchReader(patch, 0);
    for (const [c, r] of [[2, 2], [3, 3], [4, 3], [5, 4], [6, 5]]) expect([0, 1, 2].map((s) => read.value(c, r, s))).toEqual([c, r, 7]);
    expect(read.value(1, 2, 0)).toBe(0); // outside the window
    expect(read.value(7, 2, 0)).toBe(0);
  });

  it("refuses a window too large to hold, before making it", () => {
    expect(() => assemble({ col0: 0, row0: 0, col1: 9999, row1: 9999 }, 1, 0, [], 2)).toThrow(/more than the 96 MB/);
    // The same window of an 8-bit file is half the size, and fits.
    expect(assemble({ col0: 0, row0: 0, col1: 6999, row1: 6999 }, 1, 0, [], 1).data.byteLength).toBe(49_000_000);
  });

  it("keeps an 8-bit file 8-bit in its patch, and leaves out a piece of another sample size", () => {
    const patch = assemble(window, 3, 0, pieces, 1);
    expect(patch.data).toBeInstanceOf(Uint8Array);
    expect(new PatchReader(patch, 0).value(3, 3, 0)).toBe(3);
    const wide = { col0: 2, row0: 2, cols: 1, rows: 1, data: new Uint16Array([500, 500, 500]) };
    expect(new PatchReader(assemble(window, 3, 0, [wide], 1), 0).value(2, 2, 0)).toBe(0);
    expect(assemble(window, 1, 0, [], 2).data).toBeInstanceOf(Uint16Array);
  });

  it("refuses a no data value its samples cannot hold, rather than wrap it", () => {
    expect(() => assemble(window, 1, 300, [], 1)).toThrow(/does not fit 8-bit samples/);
    expect(() => assemble(window, 1, -1, [], 2)).toThrow(/does not fit 16-bit/);
    expect(assemble(window, 1, 65535, [], 2).data[0]).toBe(65535);
  });

  it("fills what no piece covers with nodata, and leaves out a piece that reaches outside the window", () => {
    const patch = assemble(window, 3, 9, pieces.slice(0, 1), 1);
    const read = new PatchReader(patch, 9);
    expect(read.value(5, 2, 0)).toBe(9);
    const stray = { col0: 0, row0: 0, cols: 3, rows: 1, data: new Uint8Array(9).fill(1) };
    expect(new PatchReader(assemble(window, 3, 9, [stray], 1), 9).value(2, 2, 0)).toBe(9);
  });

  it("blends neighbours bilinearly over those with data, and has none where the nearest pixel has none", () => {
    const read = new PatchReader(assemble(window, 3, 0, pieces, 1), 0);
    expect(read.bilinear(3.5, 3, 0)).toBeCloseTo(3.5);
    expect(read.bilinear(3.25, 3.75, 1)).toBeCloseTo(3.75);
    // (9, 5) is no data in the band 0 sense; a window over it blends only the others.
    const corner = assemble({ col0: 8, row0: 4, col1: 9, row1: 5 }, 3, 0, [cutPiece(tile(2, 1), { key: "2,1", ...shape }, { col0: 8, row0: 4, col1: 9, row1: 5 })!], 1);
    const r2 = new PatchReader(corner, 0);
    expect(r2.bilinear(8.6, 4.4, 2)).toBe(7); // the nearest (9, 4) holds data; (9, 5) is left out of the blend
    expect(r2.bilinear(8.9, 4.9, 2)).toBe(0); // the nearest is (9, 5)
  });
});
