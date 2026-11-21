import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { decodeBlock } from "./decode";
import { checkOverviews, NeedMoreBytes, parseCog, TiffProfileError, type CogLevel } from "./tiff";

const REAL = "src/sentinel2/fixtures/real";
type Oracle = { files: Record<string, { level: number; tile: number; offset: number; count: number; header_end: number; widths: number[]; histogram: Record<string, number> }> };
const oracle = JSON.parse(readFileSync(`${REAL}/oracle.json`, "utf8")) as Oracle;
const bytes = (name: string) => new Uint8Array(readFileSync(`${REAL}/${name}`));

function histogram(values: ArrayLike<number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (let i = 0; i < values.length; i++) out[values[i]] = (out[values[i]] ?? 0) + 1;
  return out;
}

describe("the COG reader, held to GDAL's own bytes from Earth Search", () => {
  it.each(Object.keys(oracle.files))("parses the real %s header: every overview, its tiles, nodata", (name) => {
    const want = oracle.files[name];
    const cog = parseCog(bytes(`${name}.head.bin`));
    expect(cog.levels.map((l) => l.width)).toEqual(want.widths);
    expect(cog.headerEnd).toBe(want.header_end);
    expect(cog.nodata).toBe(0);
    const level = cog.levels[want.level];
    expect(level.offsets[want.tile]).toBe(want.offset);
    expect(level.counts[want.tile]).toBe(want.count);
    expect(level.predictor).toBe(2);
  });

  it.each(Object.keys(oracle.files))("decodes a real %s tile to the same pixels zlib and numpy found", async (name) => {
    const want = oracle.files[name];
    const level = parseCog(bytes(`${name}.head.bin`)).levels[want.level];
    const pixels = await decodeBlock(bytes(`${name}.tile.bin`), level);
    expect(pixels.length).toBe(level.tileWidth * level.tileHeight * level.samples);
    expect(histogram(pixels)).toEqual(want.histogram);
  });

  it("says how many bytes it needs when the header runs past what was read", () => {
    const head = bytes("B12.head.bin").slice(0, 600);
    expect(() => parseCog(head)).toThrow(NeedMoreBytes);
    try { parseCog(head); } catch (e) { expect((e as NeedMoreBytes).bytes).toBeGreaterThan(600); }
  });

  it("refuses files outside the one profile it knows, so the card can abstain instead of guessing", () => {
    const good = bytes("SCL.head.bin");
    const bigEndian = good.slice(); bigEndian[0] = 0x4d; bigEndian[1] = 0x4d;
    expect(() => parseCog(bigEndian)).toThrow(TiffProfileError);
    const bigTiff = good.slice(); bigTiff[2] = 43;
    expect(() => parseCog(bigTiff)).toThrow(TiffProfileError);
    expect(() => parseCog(new Uint8Array(8))).toThrow(TiffProfileError);
  });

  it("stops inflating a decompression bomb as soon as it outgrows one tile", async () => {
    const level = { ...parseCog(bytes("SCL.head.bin")).levels[4] };
    const bomb = new Uint8Array(deflateSync(new Uint8Array(64 * 1024 * 1024))); // 64 MB of zeros in ~65 kB
    const t0 = performance.now();
    await expect(decodeBlock(bomb, level)).rejects.toThrow(/tile/);
    expect(performance.now() - t0).toBeLessThan(2_000);
  });

  it("refuses tile geometry no Sentinel-2 file has, before any tile is read", () => {
    const patched = (tag: number, value: number) => {
      const b = bytes("SCL.head.bin").slice();
      const v = new DataView(b.buffer);
      const at = v.getUint32(4, true);
      for (let i = 0; i < v.getUint16(at, true); i++) {
        const e = at + 2 + i * 12;
        if (v.getUint16(e, true) !== tag) continue;
        if (v.getUint16(e + 2, true) === 3) v.setUint16(e + 8, value, true);
        else v.setUint32(e + 8, value, true);
      }
      return b;
    };
    expect(() => parseCog(patched(322, 8192))).toThrow(TiffProfileError);
    expect(() => parseCog(patched(322, 500))).toThrow(TiffProfileError);
    expect(() => parseCog(patched(256, 60_000))).toThrow(TiffProfileError);
    expect(() => parseCog(patched(323, 256 + 16))).toThrow(TiffProfileError); // tiles must be square
  });

  it("refuses overviews that do not shrink, which would steer the overview chosen", () => {
    const lvl = (width: number, height = width): CogLevel => ({ width, height, tileWidth: 512, tileHeight: 512, samples: 1, bytesPerSample: 1, predictor: 2, offsets: [], counts: [] });
    expect(() => checkOverviews([lvl(5490), lvl(2745), lvl(1373)])).not.toThrow();
    expect(() => checkOverviews([lvl(5490), lvl(5490)])).toThrow(TiffProfileError);
    expect(() => checkOverviews([lvl(5490), lvl(2745), lvl(2745, 1000)])).toThrow(TiffProfileError);
    expect(() => checkOverviews([lvl(5490), lvl(6000)])).toThrow(TiffProfileError);
  });

  it("refuses a block whose inflated size is not one whole tile", async () => {
    const level = parseCog(bytes("SCL.head.bin")).levels[4];
    await expect(decodeBlock(bytes("B12.tile.bin"), level)).rejects.toThrow(/tile/);
  });
});
