// Tile reads merged into as few range requests as sense allows: a browser keeps six connections to S3 (HTTP/1.1),
// and a round trip to us-west-2 costs more than the few bytes GDAL leaves between neighbouring tiles.

export interface Block {
  offset: number;
  count: number;
  /** Who asked for it (a tile id), carried through to split the response. */
  key: string;
}

export interface ByteRange {
  start: number;
  /** Exclusive. */
  end: number;
  blocks: Block[];
}

/** Blocks sorted by offset and joined while the gap stays under ``maxGap`` bytes and the range under ``maxSpan``. */
export function mergeRanges(blocks: readonly Block[], maxGap = 16_384, maxSpan = 8 * 1024 * 1024): ByteRange[] {
  const unique = [...new Map(blocks.map((b) => [`${b.offset}:${b.count}`, b])).values()].sort((a, b) => a.offset - b.offset);
  const out: ByteRange[] = [];
  for (const block of unique) {
    const last = out.at(-1);
    const end = block.offset + block.count;
    if (last && block.offset - last.end <= maxGap && end - last.start <= maxSpan) {
      out[out.length - 1] = { start: last.start, end: Math.max(last.end, end), blocks: [...last.blocks, block] };
    } else {
      out.push({ start: block.offset, end, blocks: [block] });
    }
  }
  return out;
}
