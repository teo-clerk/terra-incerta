// Two things every request to the open archives needs: telling a dropped connection (worth asking again) from a
// refusal, and reading an answer without ever holding more of it than it should be.

/** fetch rejects with a TypeError when the connection fails (the network changed, a proxy reset it); an abort or a
 * timeout is a DOMException, and an answer that came back is not an exception at all. */
export const isDroppedConnection = (e: unknown): boolean => e instanceof TypeError;

/** The body, refused once it passes ``max`` bytes: a stated length past it is refused before reading, and a body
 * that states none (or lies) is stopped as soon as it runs over. */
export async function readAtMost(response: Response, max: number, what: string): Promise<Uint8Array> {
  const tooLarge = () => new Error(`${what} is larger than ${max} bytes`);
  const stated = response.headers.get("content-length");
  if (stated !== null && Number(stated) > max) {
    await response.body?.cancel();
    throw tooLarge();
  }
  if (!response.body) return new Uint8Array(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  if (chunks.length === 1) return chunks[0];
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  return out;
}

/** Whether bytes begin as every JPEG does (FF D8 FF), whatever the answer's headers said. */
export const startsLikeJpeg = (bytes: Uint8Array): boolean => bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
