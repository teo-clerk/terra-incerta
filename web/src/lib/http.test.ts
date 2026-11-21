import { describe, expect, it } from "vitest";
import { isDroppedConnection, readAtMost } from "./http";

const streamed = (chunks: number[]) => new Response(new ReadableStream<Uint8Array>({
  start(c) { for (const n of chunks) c.enqueue(new Uint8Array(n)); c.close(); },
}));

describe("reading an answer no bigger than it should be", () => {
  it("reads a body within the limit", async () => {
    expect((await readAtMost(streamed([3, 4]), 7, "the file")).byteLength).toBe(7);
  });

  it("stops a body without a stated length as soon as it passes the limit", async () => {
    await expect(readAtMost(streamed([4, 4, 4]), 7, "the catalogue's answer")).rejects.toThrow(/the catalogue's answer is larger than 7 bytes/);
  });

  it("refuses a stated length past the limit before reading anything", async () => {
    let pulls = 0;
    const body = new ReadableStream<Uint8Array>({ pull(c) { pulls += 1; c.enqueue(new Uint8Array(10)); c.close(); } }, { highWaterMark: 0 });
    const r = new Response(body, { headers: { "content-length": "10" } });
    await expect(readAtMost(r, 7, "the file")).rejects.toThrow(/larger than 7 bytes/);
    expect(pulls).toBe(0);
  });

  it("reads an empty answer as nothing", async () => {
    expect((await readAtMost(new Response(null, { status: 204 }), 7, "the file")).byteLength).toBe(0);
  });
});

describe("telling a dropped connection from a refusal", () => {
  it("counts the browser's network failure, not an abort or a timeout", () => {
    expect(isDroppedConnection(new TypeError("Failed to fetch"))).toBe(true);
    expect(isDroppedConnection(new DOMException("stopped", "AbortError"))).toBe(false);
    expect(isDroppedConnection(new DOMException("slow", "TimeoutError"))).toBe(false);
    expect(isDroppedConnection(new Error("the archive answered 403"))).toBe(false);
  });
});
