import { describe, expect, it, vi } from "vitest";
import { DIGITRAFFIC_USER, fetchJson, readCapped } from "./request";

/** A body that arrives in pieces and says no length, as a compressed or chunked answer does. */
function streamed(pieces: string[], headers: Record<string, string> = {}, status = 200): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(c) { for (const p of pieces) c.enqueue(enc.encode(p)); c.close(); },
  });
  return new Response(body, { status, headers });
}

describe("readCapped", () => {
  it("reads a body that arrives in pieces", async () => {
    expect(await readCapped(streamed(['{"a":', '1}']), 100)).toBe('{"a":1}');
  });

  it("gives up past the limit even when no length was said", async () => {
    await expect(readCapped(streamed(["x".repeat(60), "x".repeat(60)]), 100)).rejects.toThrow(/too large/);
  });

  it("gives up at once when the length said is past the limit", async () => {
    await expect(readCapped(streamed(["{}"], { "Content-Length": "5000" }), 100)).rejects.toThrow(/too large/);
  });
});

describe("fetchJson", () => {
  it("says who is asking and sends no cookie and no referrer", async () => {
    const fetchFn = vi.fn(async () => streamed(['{"ok":true}']));
    const answer = await fetchJson("https://meri.digitraffic.fi/api/ais/v1/locations", new AbortController().signal, fetchFn as unknown as typeof fetch);
    expect(answer).toEqual({ status: 200, retryAfter: null, json: { ok: true } });
    const init = (fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.credentials).toBe("omit");
    expect(init.referrerPolicy).toBe("no-referrer");
    expect(init.redirect).toBe("error");
    expect((init.headers as Record<string, string>)["Digitraffic-User"]).toBe(DIGITRAFFIC_USER);
  });

  it("gives back a refusal's status and Retry-After without reading its body", async () => {
    const fetchFn = vi.fn(async () => streamed(["Too many"], { "Retry-After": "120" }, 429));
    expect(await fetchJson("https://x.test/", new AbortController().signal, fetchFn as unknown as typeof fetch))
      .toEqual({ status: 429, retryAfter: "120", json: null });
  });
});
