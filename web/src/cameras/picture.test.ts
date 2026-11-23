import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchPicture, MAX_PICTURE_BYTES, takenAt } from "./picture";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]);
const answer = (body: BodyInit | null, headers: Record<string, string> = {}, status = 200) =>
  new Response(body, { status, headers: { "content-type": "image/jpeg", "last-modified": "Mon, 23 Nov 2026 03:04:58 GMT", ...headers } });

afterEach(() => { vi.unstubAllGlobals(); });

describe("a camera's newest picture", () => {
  it("is asked of Digitraffic with no cookie, no referrer and no cache, and comes back with the time the server gives", async () => {
    const fetcher = vi.fn(async () => answer(JPEG));
    vi.stubGlobal("fetch", fetcher);
    const got = await fetchPicture("C0150301", new AbortController().signal);
    expect(got.blob.size).toBe(JPEG.length);
    expect(got.takenMs).toBe(Date.parse("2026-11-23T03:04:58Z"));
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://weathercam.digitraffic.fi/C0150301.jpg");
    expect(init).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", redirect: "error" });
  });

  it("is a simple request with no header of its own, because Digitraffic's picture host refuses a preflight", async () => {
    const fetcher = vi.fn(async () => answer(JPEG));
    vi.stubGlobal("fetch", fetcher);
    await fetchPicture("C0150301", new AbortController().signal);
    const [, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.headers).toBeUndefined();
  });

  it("never asks for anything that is not a view's id", async () => {
    const fetcher = vi.fn(async () => answer(JPEG));
    vi.stubGlobal("fetch", fetcher);
    await expect(fetchPicture("../C0150301", new AbortController().signal)).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("refuses a refusal, a picture that is not a JPEG, and one over the cap even when it does not say its size", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => answer(null, {}, 404)));
    await expect(fetchPicture("C0150301", new AbortController().signal)).rejects.toThrow(/404/);
    vi.stubGlobal("fetch", vi.fn(async () => answer(JPEG, { "content-type": "text/html" })));
    await expect(fetchPicture("C0150301", new AbortController().signal)).rejects.toThrow(/JPEG/);
    vi.stubGlobal("fetch", vi.fn(async () => answer(new Uint8Array([60, 104, 116, 109, 108]))));
    await expect(fetchPicture("C0150301", new AbortController().signal)).rejects.toThrow(/JPEG/);
    const big = new Uint8Array(MAX_PICTURE_BYTES + 1);
    big.set(JPEG);
    vi.stubGlobal("fetch", vi.fn(async () => answer(new ReadableStream({ start(c) { c.enqueue(big.subarray(0, 600_000)); c.enqueue(big.subarray(600_000)); c.close(); } }))));
    await expect(fetchPicture("C0150301", new AbortController().signal)).rejects.toThrow(/too large/);
    vi.stubGlobal("fetch", vi.fn(async () => answer(JPEG, { "content-length": String(MAX_PICTURE_BYTES + 1) })));
    await expect(fetchPicture("C0150301", new AbortController().signal)).rejects.toThrow(/too large/);
  });
});

describe("when a picture was taken, as the server says", () => {
  const now = Date.parse("2026-11-23T03:10:00Z");
  it("reads Last-Modified, holds a time ahead of now at now, and knows nothing from nothing", () => {
    expect(takenAt("Mon, 23 Nov 2026 03:04:58 GMT", now)).toBe(Date.parse("2026-11-23T03:04:58Z"));
    expect(takenAt("Mon, 23 Nov 2026 04:00:00 GMT", now)).toBe(now);
    expect(takenAt(null, now)).toBeNull();
    expect(takenAt("yesterday", now)).toBeNull();
    expect(takenAt("Mon, 01 Jan 1990 00:00:00 GMT", now)).toBeNull();
  });
});
