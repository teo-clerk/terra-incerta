// One COG tile from its compressed bytes to samples: inflated by the browser's own zlib (DecompressionStream, no
// library) and un-differenced along each row (TIFF predictor 2). Runs in a worker; pure, so tested in Node.

import type { CogLevel } from "./tiff";

const LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

/** zlib-wrapped deflate, the framing TIFF's compression 8 uses. Stops, and throws, as soon as the output passes
 * ``maxBytes``: deflate expands up to 1000 to 1, so a corrupt tile must not be inflated in full to find it is wrong. */
export async function inflate(bytes: Uint8Array, maxBytes: number): Promise<Uint8Array> {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error(`a tile inflated past ${maxBytes} bytes, more than one tile holds`);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  return out;
}

/** Undoes horizontal differencing in place: each sample adds the same sample of the pixel to its left. Typed
 * arrays wrap on store, which is the modular sum the predictor needs. */
export function undoPredictor(samples: Uint8Array | Uint16Array, rowLength: number, rows: number, stride: number): void {
  for (let r = 0; r < rows; r++) {
    const start = r * rowLength;
    for (let i = start + stride; i < start + rowLength; i++) samples[i] += samples[i - stride];
  }
}

/** A tile's samples, row by row, interleaved: tileWidth × tileHeight × samples values. */
export async function decodeBlock(compressed: Uint8Array, level: CogLevel): Promise<Uint8Array | Uint16Array> {
  const values = level.tileWidth * level.tileHeight * level.samples;
  const raw = await inflate(compressed, values * level.bytesPerSample);
  if (raw.length !== values * level.bytesPerSample) {
    throw new Error(`a tile inflated to ${raw.length} bytes, not the ${values * level.bytesPerSample} of one ${level.tileWidth} px tile`);
  }
  let samples: Uint8Array | Uint16Array = raw;
  if (level.bytesPerSample === 2) {
    samples = new Uint16Array(raw.buffer, raw.byteOffset, values);
    if (!LITTLE_ENDIAN) for (let i = 0; i < values; i++) samples[i] = ((samples[i] & 0xff) << 8) | (samples[i] >> 8);
  }
  if (level.predictor === 2) undoPredictor(samples, level.tileWidth * level.samples, level.tileHeight, level.samples);
  return samples;
}
