import { deflateSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as decode from "./decode";
import { InflatedTiles, runCut, type CutRequest } from "./job";
import { jobWindow, splitFiles, type JobRaster } from "./runner";

/** One 8 × 8 single-band 8-bit file tile, every pixel ``value``, stored without a predictor. */
function request(key: string, value: number, window = { col0: 0, row0: 0, col1: 15, row1: 15 }): CutRequest {
  return { file: "f.tif|0", key, bytes: new Uint8Array(deflateSync(new Uint8Array(64).fill(value))), window,
    width: 16, height: 16, tileWidth: 8, tileHeight: 8, samples: 1, bytesPerSample: 1, predictor: 1 };
}

afterEach(() => vi.restoreAllMocks());

describe("a worker's inflated file tiles", () => {
  it("inflates a tile once however many jobs ask for it at the same moment, then serves it from the cache", async () => {
    const inflate = vi.spyOn(decode, "decodeBlock");
    const tiles = new InflatedTiles(1 << 20);
    const got = await Promise.all([1, 2, 3].map(() => tiles.get(request("0,0", 9))));
    expect(inflate).toHaveBeenCalledTimes(1);
    expect(got.filter((g) => g.fresh)).toHaveLength(1);
    expect(got.every((g) => g.pixels[5] === 9)).toBe(true);
    expect((await tiles.get(request("0,0", 9))).fresh).toBe(false);
    expect(inflate).toHaveBeenCalledTimes(1);
  });

  it("inflates no more than two tiles at a time, so a burst of tiles never holds them all inflating", async () => {
    let running = 0, most = 0;
    const real = decode.decodeBlock;
    vi.spyOn(decode, "decodeBlock").mockImplementation(async (bytes, level) => {
      running += 1; most = Math.max(most, running);
      await new Promise((r) => setTimeout(r, 2));
      try { return await real(bytes, level); } finally { running -= 1; }
    });
    const tiles = new InflatedTiles(1 << 20);
    const got = await Promise.all(["0,0", "1,0", "0,1", "1,1", "2,0"].map((k, i) => tiles.get(request(k, i + 1))));
    expect(most).toBe(2);
    expect(got.map((g) => g.pixels[0])).toEqual([1, 2, 3, 4, 5]);
  });

  it("inflates the value under the cursor ahead of the tiles already waiting", async () => {
    const order: number[] = [];
    const real = decode.decodeBlock;
    vi.spyOn(decode, "decodeBlock").mockImplementation(async (bytes, level) => {
      const pixels = await real(bytes, level);
      order.push(pixels[0]);
      await new Promise((r) => setTimeout(r, 2));
      return pixels;
    });
    const tiles = new InflatedTiles(1 << 20, 1);
    const queued = ["0,0", "1,0", "0,1"].map((k, i) => tiles.get(request(k, i + 1)));
    const probe = tiles.get(request("1,1", 9), true);
    await Promise.all([...queued, probe]);
    // The first was already inflating; the probe goes next, before the two that waited longer.
    expect(order).toEqual([1, 9, 2, 3]);
  });

  it("moves a tile already waiting to the front when the value under the cursor needs it", async () => {
    const order: number[] = [];
    const real = decode.decodeBlock;
    vi.spyOn(decode, "decodeBlock").mockImplementation(async (bytes, level) => {
      const pixels = await real(bytes, level);
      order.push(pixels[0]);
      await new Promise((r) => setTimeout(r, 2));
      return pixels;
    });
    const tiles = new InflatedTiles(1 << 20, 1);
    const asked = ["0,0", "1,0", "0,1"].map((k, i) => tiles.get(request(k, i + 1)));
    const probe = tiles.get(request("0,1", 3), true);
    await Promise.all([...asked, probe]);
    expect(order).toEqual([1, 3, 2]);
  });

  it("lets a failed tile be asked for again, and fails every job that waited on it", async () => {
    const tiles = new InflatedTiles(1 << 20);
    const broken = { ...request("0,0", 1), bytes: new Uint8Array([1, 2, 3]) };
    const both = await Promise.allSettled([tiles.get(broken), tiles.get(broken)]);
    expect(both.map((b) => b.status)).toEqual(["rejected", "rejected"]);
    expect((await tiles.get(request("0,0", 4))).pixels[0]).toBe(4);
  });
});

describe("cutting", () => {
  it("copies out the part of each window inside its tile, and counts the tiles it inflated", async () => {
    const tiles = new InflatedTiles(1 << 20);
    const done = await runCut({ id: 7, requests: [request("1,0", 5, { col0: 6, row0: 2, col1: 9, row1: 3 }), request("0,1", 6, { col0: 0, row0: 0, col1: 3, row1: 3 })] }, tiles);
    expect(done.id).toBe(7);
    expect(done.inflated).toBe(2);
    expect(done.pieces[0]).toMatchObject({ col0: 8, row0: 2, cols: 2, rows: 2 });
    expect(Array.from(done.pieces[0]!.data)).toEqual([5, 5, 5, 5]);
    expect(done.pieces[1]).toBeNull(); // the window misses tile (0, 1)
    expect((await runCut({ id: 8, requests: [request("1,0", 5)] }, tiles)).inflated).toBe(0);
  });
});

describe("splitting a job into cuts", () => {
  const raster = (keys: string[], grid = new Float64Array(0)): JobRaster => ({ file: "f.tif|0", width: 20, height: 20, tileWidth: 8, tileHeight: 8,
    samples: 1, bytesPerSample: 1, predictor: 1, nodata: 0, scale: 1, offset: 0, blocks: keys.map((key) => ({ key, bytes: new Uint8Array(1) })), grid });

  it("reads, when counting, the whole of the file tiles given, stopping at the file's edge", () => {
    expect(jobWindow(raster(["1,1", "2,2"]))).toEqual({ col0: 8, row0: 8, col1: 19, row1: 19 });
  });

  it("reads, when drawing, only what the tile samples, with a pixel of margin", () => {
    const grid = new Float64Array(9 * 9 * 2);
    for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) grid.set([3 + i * 0.5, 4 + j * 0.5], (j * 9 + i) * 2);
    expect(jobWindow(raster(["0,0", "1,0"], grid))).toEqual({ col0: 2, row0: 3, col1: 8, row1: 7 });
  });

  it("asks for each file tile once and gives every piece back to its own file", () => {
    const split = splitFiles([{ red: raster(["0,0", "1,0"]) }, undefined, { scl: raster(["0,0"]) }]);
    expect(split.requests.map((q) => q.key)).toEqual(["0,0", "1,0", "0,0"]);
    const piece = (n: number) => ({ col0: 0, row0: 0, cols: 1, rows: 1, data: new Uint8Array([n]) });
    const [own, none, prior] = split.files([piece(1), null, piece(3)]);
    expect(own?.red?.pieces.map((p) => p.data[0])).toEqual([1]);
    expect(none).toBeUndefined();
    expect(prior?.scl?.pieces.map((p) => p.data[0])).toEqual([3]);
    expect(split.files([null, null, null])[0]?.red?.pieces).toEqual([]); // each call gives fresh files
  });
});
