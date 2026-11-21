// A reader for one kind of file only: the cloud-optimised GeoTIFFs GDAL writes for Earth Search's Sentinel-2 L2A
// (little-endian classic TIFF, tiled, deflate, predictor 1 or 2, 8- or 16-bit unsigned, interleaved samples).
// Anything else is refused, so the page says it cannot read the scene instead of drawing it wrong. A general
// reader (geotiff.js) falls back to whole-file reads on a server it does not trust, which on a phone is 181 MB.

export interface CogLevel {
  width: number;
  height: number;
  tileWidth: number;
  tileHeight: number;
  samples: number;
  bytesPerSample: 1 | 2;
  predictor: 1 | 2;
  /** Byte offset and length of each tile, row by row. */
  offsets: readonly number[];
  counts: readonly number[];
}

export interface CogHeader {
  /** Full resolution first, then each overview. */
  levels: readonly CogLevel[];
  nodata: number | null;
  /** Where the last image directory or tile table ends: the bytes a reader must have fetched. */
  headerEnd: number;
}

/** The file is not the kind this reader knows. */
export class TiffProfileError extends Error {}

/** The header runs past the bytes given: fetch at least this many from the start and parse again. */
export class NeedMoreBytes extends Error {
  constructor(readonly bytes: number) {
    super(`the COG header needs the first ${bytes} bytes`);
  }
}

const TAG = { subfile: 254, width: 256, height: 257, bits: 258, compression: 259, samples: 277, planar: 284, predictor: 317,
  tileWidth: 322, tileHeight: 323, tileOffsets: 324, tileCounts: 325, sampleFormat: 339, nodata: 42113 } as const;
const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 6: 1, 7: 1, 8: 2, 9: 4, 11: 4, 12: 8, 16: 8, 17: 8, 18: 8 };
const DEFLATE = new Set([8, 32946]);
/** Bounds no Earth Search Sentinel-2 file comes near (10980 px, tiles of 256 to 1024 px, 1 or 3 samples): a header
 * beyond them is refused before its tiles are asked for. */
const MAX_SIDE = 20_000;
const TILE_MIN = 16, TILE_MAX = 2048, MAX_SAMPLES = 4;
const SUBFILE_MASK = 4;
const MAX_IFDS = 32;

type Tags = Map<number, number[] | string>;

function readTags(view: DataView, at: number, need: (end: number) => void): { tags: Tags; next: number; end: number } {
  need(at + 2);
  const count = view.getUint16(at, true);
  const tableEnd = at + 2 + count * 12 + 4;
  need(tableEnd);
  const tags: Tags = new Map();
  let end = tableEnd;
  for (let i = 0; i < count; i++) {
    const e = at + 2 + i * 12;
    const tag = view.getUint16(e, true), type = view.getUint16(e + 2, true), n = view.getUint32(e + 4, true);
    if (!(Object.values(TAG) as number[]).includes(tag)) continue;
    const size = TYPE_SIZE[type];
    if (size === undefined) throw new TiffProfileError(`tag ${tag} has unknown type ${type}`);
    const bytes = size * n;
    const where = bytes <= 4 ? e + 8 : view.getUint32(e + 8, true);
    need(where + bytes);
    if (bytes > 4) end = Math.max(end, where + bytes);
    if (type === 2) {
      let s = "";
      for (let k = 0; k < n; k++) { const c = view.getUint8(where + k); if (c === 0) break; s += String.fromCharCode(c); }
      tags.set(tag, s);
    } else if (type === 3 || type === 4) {
      const values: number[] = [];
      for (let k = 0; k < n; k++) values.push(type === 3 ? view.getUint16(where + 2 * k, true) : view.getUint32(where + 4 * k, true));
      tags.set(tag, values);
    } else {
      throw new TiffProfileError(`tag ${tag} has type ${type}, not SHORT, LONG or ASCII`);
    }
  }
  return { tags, next: view.getUint32(tableEnd - 4, true), end };
}

function num(tags: Tags, tag: number, fallback?: number): number {
  const v = tags.get(tag);
  if (Array.isArray(v) && v.length > 0) return v[0];
  if (fallback !== undefined) return fallback;
  throw new TiffProfileError(`tag ${tag} is missing`);
}

function level(tags: Tags): CogLevel {
  if (!tags.has(TAG.tileWidth)) throw new TiffProfileError("the image is in strips, not tiles");
  if (!DEFLATE.has(num(tags, TAG.compression))) throw new TiffProfileError(`compression ${num(tags, TAG.compression)} is not deflate`);
  if (num(tags, TAG.planar, 1) !== 1) throw new TiffProfileError("samples are stored in separate planes");
  const samples = num(tags, TAG.samples, 1);
  const bits = tags.get(TAG.bits);
  if (!Array.isArray(bits) || bits.length !== samples || bits.some((b) => b !== bits[0]) || (bits[0] !== 8 && bits[0] !== 16)) {
    throw new TiffProfileError("samples are not all 8- or 16-bit");
  }
  const format = tags.get(TAG.sampleFormat);
  if (Array.isArray(format) && format.some((f) => f !== 1)) throw new TiffProfileError("samples are not unsigned integers");
  const predictor = num(tags, TAG.predictor, 1);
  if (predictor !== 1 && predictor !== 2) throw new TiffProfileError(`predictor ${predictor} is not supported`);
  const offsets = tags.get(TAG.tileOffsets), counts = tags.get(TAG.tileCounts);
  const width = num(tags, TAG.width), height = num(tags, TAG.height);
  const tileWidth = num(tags, TAG.tileWidth), tileHeight = num(tags, TAG.tileHeight);
  if (width < 1 || height < 1 || width > MAX_SIDE || height > MAX_SIDE) throw new TiffProfileError(`an image of ${width} × ${height} px`);
  const tileOk = (t: number) => t >= TILE_MIN && t <= TILE_MAX && t % 16 === 0;
  if (!tileOk(tileWidth) || tileHeight !== tileWidth) throw new TiffProfileError(`tiles of ${tileWidth} × ${tileHeight} px`);
  if (samples < 1 || samples > MAX_SAMPLES) throw new TiffProfileError(`${samples} samples per pixel`);
  const tiles = Math.ceil(width / tileWidth) * Math.ceil(height / tileHeight);
  if (!Array.isArray(offsets) || !Array.isArray(counts) || offsets.length !== tiles || counts.length !== tiles) {
    throw new TiffProfileError("the tile tables do not match the image size");
  }
  return { width, height, tileWidth, tileHeight, samples, bytesPerSample: bits[0] === 16 ? 2 : 1, predictor, offsets, counts };
}

/** The image directories of a COG from its first bytes (16 kB covers every Earth Search Sentinel-2 file). */
/** Each overview smaller than the one before it, in both directions: the overview chosen for a resolution depends on
 * it, and a file whose "overview" is larger than the full image would steer that choice. */
export function checkOverviews(levels: readonly CogLevel[]): void {
  for (let i = 1; i < levels.length; i++) {
    if (levels[i].width >= levels[i - 1].width || levels[i].height >= levels[i - 1].height) {
      throw new TiffProfileError("an overview is not smaller than the image before it");
    }
  }
}

export function parseCog(bytes: Uint8Array): CogHeader {
  if (bytes.length < 8) throw new TiffProfileError("too short to be a TIFF");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(0, false) !== 0x4949) throw new TiffProfileError("not a little-endian TIFF");
  if (view.getUint16(2, true) !== 42) throw new TiffProfileError("not a classic TIFF (BigTIFF is not read)");
  const need = (end: number) => { if (end > bytes.length) throw new NeedMoreBytes(end); };
  const levels: CogLevel[] = [];
  let nodata: number | null = null, headerEnd = 8;
  let at = view.getUint32(4, true);
  for (let i = 0; at !== 0; i++) {
    if (i >= MAX_IFDS) throw new TiffProfileError("too many image directories");
    const { tags, next, end } = readTags(view, at, need);
    headerEnd = Math.max(headerEnd, end);
    if ((num(tags, TAG.subfile, 0) & SUBFILE_MASK) === 0) levels.push(level(tags));
    const nd = tags.get(TAG.nodata);
    if (typeof nd === "string" && nd.trim() !== "" && Number.isFinite(Number(nd))) nodata = Number(nd);
    at = next;
  }
  if (levels.length === 0) throw new TiffProfileError("no image in the file");
  checkOverviews(levels);
  return { levels, nodata, headerEnd };
}
