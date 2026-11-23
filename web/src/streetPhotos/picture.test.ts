import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchPhotoPicture, MAX_SD_BYTES, MAX_THUMB_BYTES } from "./picture";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]);
const THUMB = "https://panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net/derivates/9a/47/98/35/1331-4b8a-adce-f2173f61ffc8/thumb.jpg";
const SD = THUMB.replace("thumb.jpg", "sd.jpg");
const answer = (body: BodyInit | null, headers: Record<string, string> = {}, status = 200) =>
  new Response(body, { status, headers: { "content-type": "image/jpeg", ...headers } });
const stop = () => new AbortController().signal;

afterEach(() => { vi.unstubAllGlobals(); });

describe("a street photo's picture", () => {
  it("is asked of the instance's picture host with no cookie, no referrer and no cache", async () => {
    const fetcher = vi.fn(async () => answer(JPEG));
    vi.stubGlobal("fetch", fetcher);
    expect((await fetchPhotoPicture(THUMB, stop())).blob.size).toBe(JPEG.length);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(THUMB);
    expect(init).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", redirect: "error" });
    expect(init.headers).toBeUndefined();
  });

  it("is never asked from any other address, the full-size picture included", async () => {
    const fetcher = vi.fn(async () => answer(JPEG));
    vi.stubGlobal("fetch", fetcher);
    for (const url of [THUMB.replace("thumb.jpg", "hd.jpg"), "https://panoramax.openstreetmap.fr/derivates/9a/47/98/35/1331-4b8a-adce-f2173f61ffc8/thumb.jpg"]) {
      await expect(fetchPhotoPicture(url, stop())).rejects.toThrow("Not a picture this site shows.");
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("refuses a refusal, a picture that is not a JPEG, and one past its size's cap", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => answer(null, {}, 403)));
    await expect(fetchPhotoPicture(THUMB, stop())).rejects.toThrow("The photo's host answered 403.");
    vi.stubGlobal("fetch", vi.fn(async () => answer(JPEG, { "content-type": "text/html" })));
    await expect(fetchPhotoPicture(THUMB, stop())).rejects.toThrow(/JPEG/);
    vi.stubGlobal("fetch", vi.fn(async () => answer(new Uint8Array([60, 104, 116]))));
    await expect(fetchPhotoPicture(THUMB, stop())).rejects.toThrow(/JPEG/);
    vi.stubGlobal("fetch", vi.fn(async () => answer(new Uint8Array(MAX_THUMB_BYTES + 1))));
    await expect(fetchPhotoPicture(THUMB, stop())).rejects.toThrow(/larger than/);
    const big = new Uint8Array(MAX_THUMB_BYTES + 1);
    big.set(JPEG);
    vi.stubGlobal("fetch", vi.fn(async () => answer(big)));
    expect((await fetchPhotoPicture(SD, stop())).blob.size).toBe(MAX_THUMB_BYTES + 1);
    vi.stubGlobal("fetch", vi.fn(async () => answer(JPEG, { "content-length": String(MAX_SD_BYTES + 1) })));
    await expect(fetchPhotoPicture(SD, stop())).rejects.toThrow(/larger than/);
  });
});
