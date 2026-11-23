// One request to Digitraffic from the browser (fusion phase 7, stage 1): who is asking, as Digitraffic asks every
// client to say, and nothing of the visitor's that can be left out (no cookie, no referrer); the answer read as a
// stream and given up past a size no real answer reaches.

/** A generic name for this page in the `Digitraffic-User` header (requests without one are throttled). It names no one
 * using the page; the site's own address goes with every cross-site request anyway (the Origin header). */
export const DIGITRAFFIC_USER = "earth-globe-web";
/** An answer larger than this is not read (the whole Baltic is about a third of a megabyte). */
export const MAX_ANSWER_BYTES = 8 * 1024 * 1024;

export interface Answer {
  status: number;
  retryAfter: string | null;
  json: unknown;
}

/** The body's bytes, read as they arrive and given up (the request cancelled) once they pass `max`, whether or not
 * the answer said its length. A road camera's picture is read the same way (cameras/picture.ts). */
export async function readCappedBytes(response: Response, max: number): Promise<Uint8Array<ArrayBuffer>> {
  const declared = Number(response.headers.get("Content-Length") ?? "0");
  if (declared > max) {
    await response.body?.cancel();
    throw new Error("Digitraffic's answer was too large to read");
  }
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array(0);
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      throw new Error("Digitraffic's answer was too large to read");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { bytes.set(c, at); at += c.byteLength; }
  return bytes;
}

/** The body as text, read as `readCappedBytes` reads it. */
export async function readCapped(response: Response, max: number): Promise<string> {
  return new TextDecoder().decode(await readCappedBytes(response, max));
}

/** Asks Digitraffic; a refusal comes back as its status (and any Retry-After), a good answer as its JSON. */
export async function fetchJson(url: string, signal: AbortSignal, fetchFn: typeof fetch = fetch, max = MAX_ANSWER_BYTES): Promise<Answer> {
  const response = await fetchFn(url, {
    // A redirect is refused: after one, CSP stops checking the path, so /api/ais/v1/ would no longer hold.
    signal, credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
    headers: { Accept: "application/json", "Digitraffic-User": DIGITRAFFIC_USER },
  });
  const retryAfter = response.headers.get("Retry-After");
  if (response.status !== 200) {
    await response.body?.cancel();
    return { status: response.status, retryAfter, json: null };
  }
  return { status: 200, retryAfter, json: JSON.parse(await readCapped(response, max)) as unknown };
}
