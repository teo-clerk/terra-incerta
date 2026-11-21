import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { Broker, BudgetExceeded } from "./broker";
import { ASSET_PREFIX } from "./stac";

const URL_SCL = `${ASSET_PREFIX}33/T/TG/2026/10/X/SCL.tif`;
const head = new Uint8Array(readFileSync("src/sentinel2/fixtures/real/SCL.head.bin"));

/** A file of `size` bytes whose first 16 kB are the real SCL header and whose byte i is otherwise i mod 251. */
function file(size: number): Uint8Array {
  const f = new Uint8Array(size);
  for (let i = 0; i < size; i++) f[i] = i % 251;
  f.set(head.slice(0, Math.min(head.length, size)));
  return f;
}

type Over = { status?: number; short?: boolean; long?: boolean; failFirst?: number; dropFirst?: number; contentRange?: (a: number, b: number) => string };

function server(f: Uint8Array, over: Over = {}) {
  let failures = over.failFirst ?? 0, drops = over.dropFirst ?? 0;
  return vi.fn(async (_url: string, init?: RequestInit) => {
    const range = new Headers(init?.headers).get("Range")!;
    const [, a, b] = /bytes=(\d+)-(\d+)/.exec(range)!.map(Number);
    if (drops > 0) { drops -= 1; throw new TypeError("Failed to fetch"); }
    if (failures > 0) { failures -= 1; return new Response("busy", { status: 503 }); }
    const body = f.slice(a, over.short ? b : over.long ? b + 11 : b + 1);
    const headers = over.contentRange ? { "content-range": over.contentRange(a, b) } : undefined;
    return new Response(body, { status: over.status ?? 206, headers });
  });
}

const broker = (fetchImpl: typeof fetch, budget = 10_000_000) =>
  new Broker({ budget, allowedPrefix: ASSET_PREFIX, fetchImpl, retryDelayMs: () => 0 });

describe("the broker: the only place the page reads Sentinel-2 bytes", () => {
  it("reads a file's header once and parses it", async () => {
    const fetchImpl = server(file(2_000_000));
    const b = broker(fetchImpl as unknown as typeof fetch);
    const [h1, h2] = await Promise.all([b.header(URL_SCL), b.header(URL_SCL)]);
    expect(h1).toBe(h2);
    expect(h1.levels).toHaveLength(5);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(b.stats()).toEqual({ bytes: 16_384, requests: 1 });
  });

  it("fetches tiles in merged ranges and hands back each tile's own bytes", async () => {
    const f = file(2_000_000);
    const fetchImpl = server(f);
    const b = broker(fetchImpl as unknown as typeof fetch);
    const level = (await b.header(URL_SCL)).levels[4];
    const got = await b.blocks(URL_SCL, 4, level, [{ tx: 0, ty: 0 }, { tx: 1, ty: 0 }]);
    expect(fetchImpl).toHaveBeenCalledTimes(2); // header + one merged range for two neighbouring tiles
    for (const [key, t] of [["0,0", 0], ["1,0", 1]] as const) {
      const o = level.offsets[t], c = level.counts[t];
      expect(got.get(key)).toEqual(f.slice(o, o + c));
    }
    // A second ask is served from memory.
    await b.blocks(URL_SCL, 4, level, [{ tx: 0, ty: 0 }]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("peeks at a tile it has already read, and never asks for one to peek", async () => {
    const f = file(2_000_000);
    const fetchImpl = server(f);
    const b = broker(fetchImpl as unknown as typeof fetch);
    const level = (await b.header(URL_SCL)).levels[4];
    expect(b.peek(URL_SCL, 4, 0, 0)).toBeNull();
    await b.blocks(URL_SCL, 4, level, [{ tx: 0, ty: 0 }]);
    expect(b.peek(URL_SCL, 4, 0, 0)).toEqual(f.slice(level.offsets[0], level.offsets[0] + level.counts[0]));
    expect(b.peek(URL_SCL, 4, 1, 0)).toBeNull();
    expect(b.peek(URL_SCL, 3, 0, 0)).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("keeps the first read inside a file smaller than 16 kB, using the catalogue's size", async () => {
    const small = file(head.length).slice(0, 9_000);
    small.set(head.slice(0, 9_000));
    const fetchImpl = server(small);
    // The real SCL header ends at 4044 bytes, so 9000 is enough.
    const h = await broker(fetchImpl as unknown as typeof fetch).header(URL_SCL, 9_000);
    expect(h.levels).toHaveLength(5);
    expect(new Headers((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].headers).get("Range")).toBe("bytes=0-8999");
  });

  it("refuses a tile the header says is bigger than any compressed tile could be", async () => {
    const fetchImpl = server(file(2_000_000));
    const b = broker(fetchImpl as unknown as typeof fetch);
    const level = (await b.header(URL_SCL)).levels[4];
    const huge = { ...level, counts: level.counts.map((c, i) => (i === 0 ? 30_000_000 : c)) };
    await expect(b.blocks(URL_SCL, 4, huge, [{ tx: 0, ty: 0 }])).rejects.toThrow(/larger than a tile/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("never follows a redirect, which the page's path-scoped policy could not check", async () => {
    const fetchImpl = server(file(2_000_000));
    await broker(fetchImpl as unknown as typeof fetch).header(URL_SCL);
    expect((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1]).toMatchObject({ redirect: "error", credentials: "omit", referrerPolicy: "no-referrer" });
  });

  it("reads a file tile once when several Cesium tiles ask for it at the same moment", async () => {
    const fetchImpl = server(file(2_000_000));
    const b = broker(fetchImpl as unknown as typeof fetch);
    const level = (await b.header(URL_SCL)).levels[4];
    const asks = Array.from({ length: 6 }, () => b.blocks(URL_SCL, 4, level, [{ tx: 0, ty: 0 }]));
    const got = await Promise.all(asks);
    expect(fetchImpl).toHaveBeenCalledTimes(2); // the header, then the tile once
    expect(new Set(got.map((m) => m.get("0,0")!.byteLength)).size).toBe(1);
    expect(b.stats().bytes).toBe(16_384 + level.counts[0]);
  });

  it("never has more than six requests in flight, and reserves budget before it asks", async () => {
    let live = 0, peak = 0;
    const f = file(2_000_000);
    const slow = vi.fn(async (_u: string, init?: RequestInit) => {
      live += 1; peak = Math.max(peak, live);
      await new Promise((r) => setTimeout(r, 5));
      live -= 1;
      const [, a, z] = /bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get("Range")!)!.map(Number);
      return new Response(f.slice(a, z + 1), { status: 206 });
    });
    const b = broker(slow as unknown as typeof fetch, 16_384 * 4);
    const level = (await b.header(URL_SCL)).levels[0];
    // Twenty far-apart tiles (no merging), against a budget that only fits a few.
    const tiles = Array.from({ length: 20 }, (_, i) => ({ tx: i % 11, ty: Math.floor(i / 11) * 5 }));
    await Promise.allSettled(tiles.map((t) => b.blocks(URL_SCL, 0, level, [t])));
    expect(peak).toBeLessThanOrEqual(6);
    expect(b.stats().bytes).toBeLessThanOrEqual(16_384 * 4);
  });

  it("stops waiting to retry when the picture is closed", async () => {
    const fetchImpl = server(file(2_000_000), { failFirst: 1 });
    const b = new Broker({ budget: 1e7, allowedPrefix: ASSET_PREFIX, fetchImpl: fetchImpl as unknown as typeof fetch, retryDelayMs: () => 60_000 });
    const asked = b.header(URL_SCL);
    await new Promise((r) => setTimeout(r, 10));
    b.abort();
    await expect(asked).rejects.toThrow(/closed/);
  });

  it("refuses a host outside the collection's bucket path", async () => {
    const b = broker(server(file(100)) as unknown as typeof fetch);
    await expect(b.header("https://example.org/SCL.tif")).rejects.toThrow(/not read/);
  });

  it("refuses a whole-file answer (200) and a short one, rather than trusting them", async () => {
    await expect(broker(server(file(2_000_000), { status: 200 }) as unknown as typeof fetch).header(URL_SCL)).rejects.toThrow(/206/);
    await expect(broker(server(file(2_000_000), { short: true }) as unknown as typeof fetch).header(URL_SCL)).rejects.toThrow(/bytes/);
  });

  it("tries a busy server again, twice", async () => {
    const fetchImpl = server(file(2_000_000), { failFirst: 2 });
    await expect(broker(fetchImpl as unknown as typeof fetch).header(URL_SCL)).resolves.toBeTruthy();
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    const worse = server(file(2_000_000), { failFirst: 3 });
    await expect(broker(worse as unknown as typeof fetch).header(URL_SCL)).rejects.toThrow(/503/);
  });

  it("asks again when the connection drops (the network changed under it), twice, then gives up", async () => {
    expect((await broker(server(file(2_000_000), { dropFirst: 2 }) as unknown as typeof fetch).header(URL_SCL)).levels.length).toBeGreaterThan(0);
    await expect(broker(server(file(2_000_000), { dropFirst: 3 }) as unknown as typeof fetch).header(URL_SCL)).rejects.toThrow(/Failed to fetch/);
  });

  it("refuses a range answer longer than the range, and one whose Content-Range names other bytes", async () => {
    await expect(broker(server(file(2_000_000), { long: true }) as unknown as typeof fetch).header(URL_SCL)).rejects.toThrow(/larger than/);
    const elsewhere = server(file(2_000_000), { contentRange: (a, b) => `bytes ${a + 1}-${b + 1}/2000000` });
    await expect(broker(elsewhere as unknown as typeof fetch).header(URL_SCL)).rejects.toThrow(/other bytes/);
    const honest = server(file(2_000_000), { contentRange: (a, b) => `bytes ${a}-${b}/2000000` });
    expect((await broker(honest as unknown as typeof fetch).header(URL_SCL)).levels.length).toBeGreaterThan(0);
  });

  it("stops at a number of requests, so a file of many tiny scattered tiles cannot flood the archive under the byte budget", async () => {
    const b = new Broker({ budget: 1e7, allowedPrefix: ASSET_PREFIX, fetchImpl: server(file(2_000_000)) as unknown as typeof fetch, retryDelayMs: () => 0, maxRequests: 2 });
    await b.header(URL_SCL);
    await b.header(URL_SCL.replace("SCL", "B12"));
    await expect(b.header(URL_SCL.replace("SCL", "B8A"))).rejects.toThrow(/2 requests/);
    expect(b.stats().requests).toBe(2);
  });

  it("stops at its byte budget instead of downloading past it", async () => {
    const b = broker(server(file(2_000_000)) as unknown as typeof fetch, 10_000);
    await expect(b.header(URL_SCL)).rejects.toThrow(BudgetExceeded);
    expect(b.stats().bytes).toBe(0);
  });
});
