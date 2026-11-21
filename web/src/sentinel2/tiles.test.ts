import { readdirSync, readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InflatedTiles, runCount, runCut, runDraw, type WorkerJob, type WorkerReply } from "./job";
import { measureBurn } from "./burnArea";
import { SEVERITY } from "./severity";
import { REPLACE_MAX, RenderPool, STALL_MS, defaultPoolSize, type WorkerLike } from "./pool";
import { LocalRunner, type JobRaster } from "./runner";
import { regionAround, type Scene } from "./stac";
import { SceneTiles, type TileSource } from "./tiles";
import type { CogHeader, CogLevel } from "./tiff";
import { toUtm, utmFromEpsg } from "./utm";

const ZONE = utmFromEpsg(32633)!;
const AT = { lat: 41.83, lon: 12.67 };
const corner = toUtm(AT.lat + 0.2, AT.lon - 0.3, ZONE);
const X0 = Math.round(corner.e / 10) * 10, Y0 = Math.round(corner.n / 10) * 10;
// A 6000 px, 10 m true-colour file with one overview, the west half red and the east half green.
const WIDTH = 6000, TILE = 1024;
const level = (width: number, tile: number): CogLevel => {
  const n = Math.ceil(width / tile) ** 2;
  return { width, height: width, tileWidth: tile, tileHeight: tile, samples: 3, bytesPerSample: 1, predictor: 2,
    offsets: Array.from({ length: n }, (_, i) => 1000 + i * 10), counts: Array(n).fill(10) };
};
const HEADER: CogHeader = { levels: [level(WIDTH, TILE), level(3000, 512)], nodata: 0, headerEnd: 900 };

function compressedTile(levelWidth: number, tile: number, tx: number): Uint8Array {
  const raw = new Uint8Array(tile * tile * 3);
  for (let r = 0; r < tile; r++) {
    for (let c = 0; c < tile; c++) {
      const col = tx * tile + c;
      const rgb = col < levelWidth / 2 ? [200, 30, 30] : [30, 200, 30];
      // Horizontally differenced, as predictor 2 stores it.
      const prev = c === 0 ? [0, 0, 0] : (tx * tile + c - 1 < levelWidth / 2 ? [200, 30, 30] : [30, 200, 30]);
      raw.set(rgb.map((v, k) => (v - prev[k] + 256) % 256), (r * tile + c) * 3);
    }
  }
  return new Uint8Array(deflateSync(raw));
}

function source(): TileSource & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    header: vi.fn(async () => HEADER),
    peek: () => null,
    blocks: async (_href, li, lvl, tiles) => {
      asked.push(...tiles.map((t) => `${li}:${t.tx},${t.ty}`));
      return new Map(tiles.map((t) => [`${t.tx},${t.ty}`, compressedTile(lvl.width, lvl.tileWidth, t.tx)]));
    },
  };
}

const scene = {
  id: "S2C_T33TTG_20261031T100136_L2A", zone: ZONE, epsg: 32633,
  assets: { visual: { href: "x/TCI.tif", affine: { x0: X0, y0: Y0, res: 10 }, width: WIDTH, height: WIDTH, scale: 1, offset: 0, fileSize: 1 } },
} as unknown as Scene;

/** Runs jobs in-process, exactly as the worker would. */
/** A worker run in this thread: each message is structured-cloned both ways and its transferred buffers moved
 * (detached at the sender), as a real worker's are. */
function inProcess(refuse: () => boolean = () => false): WorkerLike {
  let tiles = new InflatedTiles(1 << 26);
  const w: WorkerLike = {
    onmessage: null, onerror: null, terminate: vi.fn(),
    postMessage(msg: unknown, transfer: Transferable[] = []) {
      if (refuse() && !("type" in (msg as object))) throw new Error("cannot clone");
      const m = structuredClone(msg, { transfer }) as WorkerJob | { type: "config"; cacheBytes: number };
      if ("type" in m) { tiles = new InflatedTiles(m.cacheBytes); return; }
      const done: Promise<WorkerReply> = m.kind === "cut" ? runCut(m, tiles) : Promise.resolve(m.kind === "draw" ? runDraw(m) : runCount(m));
      void done.then((d) => {
        const moved = "pieces" in d ? d.pieces.flatMap((p) => (p ? [p.data.buffer] : [])) : "rgba" in d ? [d.rgba.buffer] : [];
        w.onmessage?.({ data: structuredClone(d, { transfer: moved }) } as MessageEvent);
      });
    },
  };
  return w;
}

/** Every step of a job in place, on one cache: exactly what the workers run. */
const inline = () => new LocalRunner();

function rectAround(lat: number, lon: number, level: number) {
  const span = 180 / 2 ** level;
  const west = Math.floor(lon / span) * span, south = Math.floor(lat / span) * span;
  return { west, south, east: west + span, north: south + span };
}

describe("planning a scene's Cesium tiles", () => {
  it("draws a tile from the right overview and reads only file tiles inside the region", async () => {
    const src = source();
    const tiles = new SceneTiles(scene, regionAround(AT.lat, AT.lon), src, inline());
    const rgba = await tiles.tile(rectAround(AT.lat, AT.lon, 13), "true");
    expect(rgba).not.toBeNull();
    expect(src.asked.every((a) => a.startsWith("0:"))).toBe(true); // ~7 m tile pixels: full resolution
    const coarse = await tiles.tile(rectAround(AT.lat, AT.lon, 11), "true");
    expect(coarse).not.toBeNull();
    expect(src.asked.some((a) => a.startsWith("1:"))).toBe(true); // ~28 m tile pixels: the 20 m overview
    expect(tiles.stats.tiles).toBe(2);
    expect(tiles.stats.finestM).toBe(10);
    expect(src.header).toHaveBeenCalledTimes(1);
  });

  it("finds nothing to draw outside the region, without reading a byte", async () => {
    const src = source();
    const tiles = new SceneTiles(scene, regionAround(AT.lat, AT.lon), src, inline());
    expect(await tiles.tile(rectAround(AT.lat + 1, AT.lon, 13), "true")).toBeNull();
    expect(src.asked).toEqual([]);
    expect(tiles.stats.empty).toBe(1);
  });

  it("refuses a file that does not match the catalogue", async () => {
    const src = { ...source(), header: async () => ({ ...HEADER, levels: [level(5000, TILE)] }) };
    const tiles = new SceneTiles(scene, regionAround(AT.lat, AT.lon), src, inline());
    await expect(tiles.tile(rectAround(AT.lat, AT.lon, 13), "true")).rejects.toThrow(/catalogue/);
  });
});

describe("planning the band views", () => {
  // The same place as 16-bit bands: red and near-infrared at 10 m (6000 px), shortwave and narrow near-infrared at
  // 20 m (3000 px), and the 20 m mask. Every file has one overview at half its resolution.
  const bandLevel = (width: number, tile: number, bytesPerSample: 1 | 2): CogLevel => ({ ...level(width, tile), samples: 1, bytesPerSample });
  const HEADERS: Record<string, CogHeader> = {
    "x/B04.tif": { levels: [bandLevel(6000, 1024, 2), bandLevel(3000, 512, 2)], nodata: 0, headerEnd: 900 },
    "x/B08.tif": { levels: [bandLevel(6000, 1024, 2), bandLevel(3000, 512, 2)], nodata: 0, headerEnd: 900 },
    "x/B8A.tif": { levels: [bandLevel(3000, 512, 2), bandLevel(1500, 256, 2)], nodata: 0, headerEnd: 900 },
    "x/B12.tif": { levels: [bandLevel(3000, 512, 2), bandLevel(1500, 256, 2)], nodata: 0, headerEnd: 900 },
    "x/SCL.tif": { levels: [bandLevel(3000, 512, 1), bandLevel(1500, 256, 1)], nodata: 0, headerEnd: 900 },
    // The picture before a fire, on the same tile.
    "b/B8A.tif": { levels: [bandLevel(3000, 512, 2), bandLevel(1500, 256, 2)], nodata: 0, headerEnd: 900 },
    "b/B12.tif": { levels: [bandLevel(3000, 512, 2), bandLevel(1500, 256, 2)], nodata: 0, headerEnd: 900 },
    "b/SCL.tif": { levels: [bandLevel(3000, 512, 1), bandLevel(1500, 256, 1)], nodata: 0, headerEnd: 900 },
  };
  // After: a fresh burn (B8A 0.10, B12 0.30); before: leaves (0.35, 0.08).
  const VALUE: Record<string, number> = { "x/B04.tif": 1500, "x/B08.tif": 5500, "x/B8A.tif": 2000, "x/B12.tif": 4000, "x/SCL.tif": 4,
    "b/B8A.tif": 4500, "b/B12.tif": 1800, "b/SCL.tif": 5 };

  /** A tile of one constant value, horizontally differenced (predictor 2) and deflated. */
  function constantTile(lvl: CogLevel, v: number): Uint8Array {
    const n = lvl.tileWidth * lvl.tileHeight;
    const raw = lvl.bytesPerSample === 2 ? new Uint16Array(n) : new Uint8Array(n);
    for (let r = 0; r < lvl.tileHeight; r++) raw[r * lvl.tileWidth] = v;
    return new Uint8Array(deflateSync(new Uint8Array(raw.buffer)));
  }

  function bandSource(headers = HEADERS): TileSource & { asked: string[] } {
    const asked: string[] = [];
    const read = new Map<string, Uint8Array>();
    return {
      asked,
      header: async (href) => headers[href],
      peek: (href, li, tx, ty) => read.get(`${href}|${li}|${tx},${ty}`) ?? null,
      blocks: async (href, li, lvl, tiles) => {
        asked.push(...tiles.map(() => `${href.slice(2, -4)}@${li}`));
        const out = new Map(tiles.map((t) => [`${t.tx},${t.ty}`, constantTile(lvl, VALUE[href])]));
        for (const [key, b] of out) read.set(`${href}|${li}|${key}`, b);
        return out;
      },
    };
  }

  const at = (href: string, res: number, width: number) =>
    ({ href, affine: { x0: X0, y0: Y0, res }, width, height: width, scale: 0.0001, offset: -0.1, fileSize: 1 });
  const bandScene = {
    ...scene,
    assets: { ...scene.assets, red: at("x/B04.tif", 10, 6000), nir: at("x/B08.tif", 10, 6000), nir08: at("x/B8A.tif", 20, 3000),
      swir22: at("x/B12.tif", 20, 3000), scl: { ...at("x/SCL.tif", 20, 3000), scale: 1, offset: 0 } },
  } as unknown as Scene;

  it("draws vegetation from 10 m red and near-infrared and the 20 m mask, in one job", async () => {
    const src = bandSource();
    const tiles = new SceneTiles(bandScene, regionAround(AT.lat, AT.lon), src, inline());
    const rgba = await tiles.tile(rectAround(AT.lat, AT.lon, 13), "vegetation");
    expect(rgba![3]).toBe(255);
    expect(rgba![1]).toBeGreaterThan(rgba![0] + 30); // NDVI 0.8 is green
    expect(new Set(src.asked)).toEqual(new Set(["B04@0", "B08@0", "SCL@0"]));
    expect(tiles.stats.finestM).toBe(10);
  });

  it("draws infrared no finer than its 20 m bands, reading red from its 20 m overview", async () => {
    const src = bandSource();
    const tiles = new SceneTiles(bandScene, regionAround(AT.lat, AT.lon), src, inline());
    const rgba = await tiles.tile(rectAround(AT.lat, AT.lon, 13), "infrared");
    expect(rgba![3]).toBe(255);
    expect(new Set(src.asked)).toEqual(new Set(["B12@0", "B8A@0", "B04@1"]));
    expect(tiles.stats.finestM).toBe(20);
  });

  it("says which file a scene lacks for a view", async () => {
    const tiles = new SceneTiles(scene, regionAround(AT.lat, AT.lon), bandSource(), inline());
    await expect(tiles.tile(rectAround(AT.lat, AT.lon, 13), "vegetation")).rejects.toThrow(/red, nir, scl/);
  });

  it("reads the values under a point from file tiles already read, and nothing before any are", async () => {
    const src = bandSource();
    const tiles = new SceneTiles(bandScene, regionAround(AT.lat, AT.lon), src, inline());
    expect(await tiles.probe(AT.lat, AT.lon, "vegetation")).toBeNull();
    expect(src.asked).toEqual([]);
    await tiles.tile(rectAround(AT.lat, AT.lon, 13), "vegetation");
    const asked = src.asked.length;
    const reading = await tiles.probe(AT.lat, AT.lon, "vegetation");
    expect(reading?.values).toEqual({ red: [1500], nir: [5500], scl: [4] });
    expect(reading?.resM).toEqual({ red: 10, nir: 10, scl: 20 });
    expect(reading?.nodata).toEqual({ red: 0, nir: 0, scl: 0 });
    expect(src.asked.length).toBe(asked); // a reading never fetches
    expect(await tiles.probe(AT.lat + 1, AT.lon, "vegetation")).toBeNull(); // off the file
  });

  it("reads the value under the cursor through the workers that hold the file tiles", async () => {
    const pool = new RenderPool(2, inProcess, 1 << 26);
    const tiles = new SceneTiles(bandScene, regionAround(AT.lat, AT.lon), bandSource(), pool);
    await tiles.tile(rectAround(AT.lat, AT.lon, 13), "vegetation");
    expect((await tiles.probe(AT.lat, AT.lon, "vegetation"))?.values).toEqual({ red: [1500], nir: [5500], scl: [4] });
    pool.close();
  });

  it("reads the coarser overview where only that has been read", async () => {
    const src = bandSource();
    const tiles = new SceneTiles(bandScene, regionAround(AT.lat, AT.lon), src, inline());
    await tiles.tile(rectAround(AT.lat, AT.lon, 11), "vegetation"); // ~28 m pixels: the 20 m overview of red
    const reading = await tiles.probe(AT.lat, AT.lon, "vegetation");
    expect(reading?.resM.red).toBe(20);
  });

  const beforeScene = {
    ...scene, id: "S2C_T33TTG_20261021T100136_L2A",
    assets: { nir08: at("b/B8A.tif", 20, 3000), swir22: at("b/B12.tif", 20, 3000), scl: { ...at("b/SCL.tif", 20, 3000), scale: 1, offset: 0 } },
  } as unknown as Scene;
  const pair = (src: TileSource) => {
    const region = regionAround(AT.lat, AT.lon);
    const before = new SceneTiles(beforeScene, region, src, inline());
    return { before, after: new SceneTiles(bandScene, region, src, inline(), undefined, 256, before) };
  };
  const high = SEVERITY.find((c) => c.label === "High")!;

  it("draws burn severity from both pictures of the tile in one job, no finer than their 20 m bands", async () => {
    const src = bandSource();
    const { after } = pair(src);
    const rgba = await after.tile(rectAround(AT.lat, AT.lon, 13), "severity");
    expect(Array.from(rgba!.slice(0, 4))).toEqual([...high.rgb, 255]);
    expect(new Set(src.asked)).toEqual(new Set(["B8A@0", "B12@0", "SCL@0"]));
    expect(src.asked.filter((a) => a.startsWith("B8A")).length).toBe(2); // once from each picture
    expect(after.stats.finestM).toBe(20);
  });

  it("refuses severity without the picture before", async () => {
    const tiles = new SceneTiles(bandScene, regionAround(AT.lat, AT.lon), bandSource(), inline());
    await expect(tiles.tile(rectAround(AT.lat, AT.lon, 13), "severity")).rejects.toThrow(/picture before/);
  });

  it("reads the values under a point in the picture before from the bytes the severity view read", async () => {
    const src = bandSource();
    const { before, after } = pair(src);
    await after.tile(rectAround(AT.lat, AT.lon, 13), "severity");
    expect((await before.probe(AT.lat, AT.lon, "severity"))?.values).toEqual({ nir08: [4500], swir22: [1800], scl: [5] });
    expect((await after.probe(AT.lat, AT.lon, "severity"))?.values).toEqual({ nir08: [2000], swir22: [4000], scl: [4] });
  });

  it("measures burned area over the whole box once, on the files' 40 m overviews", async () => {
    const src = bandSource();
    const { before, after } = pair(src);
    const burn = await measureBurn(after, before, inline());
    expect(burn.resM).toBe(40);
    expect(burn.counts.byClass[SEVERITY.indexOf(high)]).toBe(burn.counts.samples);
    expect(burn.counts.samples).toBeGreaterThan(100_000);
    expect(new Set(src.asked)).toEqual(new Set(["B8A@1", "B12@1", "SCL@1"]));
    // The box's tiles only: about 620 × 560 pixels at 40 m in 256 px tiles, from each picture.
    expect(src.asked.filter((a) => a === "B8A@1").length).toBeLessThanOrEqual(2 * 16);
  });

  it("refuses a band stored as bytes where the catalogue promises 16-bit reflectance", async () => {
    const wrong = { ...HEADERS, "x/B04.tif": { ...HEADERS["x/B04.tif"], levels: [bandLevel(6000, 1024, 1), bandLevel(3000, 512, 1)] } };
    const tiles = new SceneTiles(bandScene, regionAround(AT.lat, AT.lon), bandSource(wrong), inline());
    await expect(tiles.tile(rectAround(AT.lat, AT.lon, 13), "vegetation")).rejects.toThrow(/catalogue/);
  });
});

describe("what the card reads off the tiles", () => {
  it("keeps the finest overview drawn and a bounded record of timings, and says when a tile is drawn", async () => {
    const drawn = vi.fn();
    const tiles = new SceneTiles(scene, regionAround(AT.lat, AT.lon), source(), inline(), drawn);
    await tiles.tile(rectAround(AT.lat, AT.lon, 11), "true");
    await tiles.tile(rectAround(AT.lat, AT.lon, 13), "true");
    await tiles.tile(rectAround(AT.lat, AT.lon, 11), "true");
    expect(tiles.stats.finestM).toBe(10);
    expect(drawn).toHaveBeenCalledTimes(3);
    for (let i = 0; i < 600; i++) tiles.stats.record(1, 1, 20);
    expect(tiles.stats.drawMs.length).toBeLessThanOrEqual(500);
    expect(tiles.stats.finestM).toBe(10);
  });

  it("counts the file tiles sent to the workers and how many times they were inflated, so a tile inflated twice shows", async () => {
    const tiles = new SceneTiles(scene, regionAround(AT.lat, AT.lon), source(), inline());
    await tiles.tile(rectAround(AT.lat, AT.lon, 13), "true");
    const once = { inflations: tiles.stats.inflations, fileTiles: tiles.stats.fileTiles };
    expect(once.fileTiles).toBeGreaterThan(0);
    expect(once.inflations).toBe(once.fileTiles);
    await tiles.tile(rectAround(AT.lat, AT.lon, 13), "true"); // the same tile: every file tile is in the cache
    expect(tiles.stats.inflations).toBe(once.inflations);
    expect(tiles.stats.fileTiles).toBe(once.fileTiles);
  });
});

describe("the render pool", () => {
  type Sent = { kind: string; keys: string[] };
  /** A worker that answers each job (a cut with no pieces, a draw with a blank tile) at once, or one at a time every
   * ``everyMs``, or never when ``quiet``, noting what it was sent. */
  function fakeWorker(quiet = false, everyMs = 0): WorkerLike & { sent: Sent[] } {
    const queue: object[] = [];
    const answer = (data: object) => {
      if (!everyMs) return queueMicrotask(() => w.onmessage?.({ data } as MessageEvent));
      queue.push(data);
      if (queue.length === 1) setTimeout(function next() { w.onmessage?.({ data: queue.shift() } as MessageEvent); if (queue.length) setTimeout(next, everyMs); }, everyMs);
    };
    const w: WorkerLike & { sent: Sent[] } = {
      sent: [], onmessage: null, onerror: null, terminate: vi.fn(),
      postMessage(msg: unknown) {
        if ("type" in (msg as object)) return;
        const m = msg as WorkerJob;
        w.sent.push({ kind: m.kind, keys: m.kind === "cut" ? m.requests.map((q) => `${q.file}|${q.key}`) : [] });
        if (quiet) return;
        answer(m.kind === "cut" ? { id: m.id, ok: true, pieces: m.requests.map(() => null), inflated: m.requests.length, ms: 1 }
          : m.kind === "draw" ? { id: m.id, ok: true, rgba: new Uint8ClampedArray(64), ms: 1 } : { id: m.id, ok: true, counts: null });
      },
    };
    return w;
  }
  const raster = (keys: string[]): JobRaster => ({ file: "a/TCI.tif|0", width: 4096, height: 4096, tileWidth: 1024, tileHeight: 1024, samples: 3,
    bytesPerSample: 1, predictor: 2, nodata: 0, scale: 1, offset: 0, blocks: keys.map((key) => ({ key, bytes: new Uint8Array(4) })), grid: new Float64Array(0) });
  const job = (keys: string[]) => ({ mode: "true" as const, tilePx: 4, rasters: { visual: raster(keys) } });
  const outcome = (p: Promise<unknown>) => p.then(() => "done", (e: Error) => e.message);

  afterEach(() => { vi.useRealTimers(); });

  it("cuts each file tile at the one worker that owns it, gives new tiles to the worker owning least, and shares out the drawing", async () => {
    const workers: ReturnType<typeof fakeWorker>[] = [];
    const pool = new RenderPool(3, () => { const w = fakeWorker(); workers.push(w); return w; }, 1 << 26);
    const tiles = [["0,0", "1,0"], ["1,0", "2,0"], ["0,0", "1,0", "0,1", "1,1"], ["1,1"], ["2,0", "2,1"], ["0,1"], ["0,0"]];
    const done = await Promise.all(tiles.map((keys) => pool.render(job(keys))));
    expect(done.every((d) => d.rgba.length === 64)).toBe(true);
    expect(done[2].inflated).toBe(4);
    const holders = new Map<string, Set<number>>();
    workers.forEach((w, i) => w.sent.filter((m) => m.kind === "cut").forEach((m) => m.keys.forEach((k) => holders.set(k, new Set([...(holders.get(k) ?? []), i])))));
    expect(holders.size).toBe(6);
    for (const [key, at] of holders) expect(at.size, key).toBe(1);
    // Six file tiles of one size over three workers: two each, so their equal caches hold equal shares.
    expect([0, 1, 2].map((i) => [...holders.values()].filter((at) => at.has(i)).length)).toEqual([2, 2, 2]);
    expect(workers.filter((w) => w.sent.some((m) => m.kind === "draw")).length).toBeGreaterThanOrEqual(2);
    pool.close();
    await expect(pool.render(job(["0,0"]))).rejects.toThrow(/closed/);
  });

  it("replaces a worker that crashes and tries its jobs again on the new one, leaving the healthy workers' alone", async () => {
    const workers: ReturnType<typeof fakeWorker>[] = [];
    const pool = new RenderPool(2, () => { const w = fakeWorker(workers.length === 0); workers.push(w); return w; }, 1 << 26);
    // The first new file tile goes to the first worker (the broken one), the next to the second.
    const stuck = outcome(pool.render(job(["0,0"])));
    const fine = outcome(pool.render(job(["1,0"])));
    await new Promise((r) => setTimeout(r, 0));
    workers[0].onerror?.({ message: "boom" } as ErrorEvent);
    expect(await Promise.all([stuck, fine])).toEqual(["done", "done"]);
    expect(workers[0].terminate).toHaveBeenCalled();
    expect(workers).toHaveLength(3);
    expect(workers[2].sent.map((m) => m.keys).flat()).toEqual(["a/TCI.tif|0|0,0"]);
    expect(workers[1].sent.filter((m) => m.kind === "cut").map((m) => m.keys).flat()).toEqual(["a/TCI.tif|0|1,0"]);
    expect(pool.replaced).toBe(1);
    pool.close();
  });

  it("takes a worker silent for STALL_MS with jobs waiting for stuck, however many more it is sent, and draws on its replacement", async () => {
    vi.useFakeTimers();
    const workers: ReturnType<typeof fakeWorker>[] = [];
    const pool = new RenderPool(1, () => { const w = fakeWorker(workers.length === 0); workers.push(w); return w; }, 1 << 26);
    const first = outcome(pool.render(job(["0,0"])));
    await vi.advanceTimersByTimeAsync(STALL_MS - 1000);
    // A job sent late does not buy the silent worker more time.
    const second = outcome(pool.render(job(["1,0"])));
    expect(pool.replaced).toBe(0);
    await vi.advanceTimersByTimeAsync(1000);
    expect(pool.replaced).toBe(1);
    expect(await Promise.all([first, second])).toEqual(["done", "done"]);
    expect(workers[0].terminate).toHaveBeenCalled();
    pool.close();
  });

  it("leaves alone a slow worker that keeps answering", async () => {
    vi.useFakeTimers();
    const pool = new RenderPool(1, () => fakeWorker(false, STALL_MS * 0.75), 1 << 26);
    const all = Promise.all([0, 1, 2].map((i) => outcome(pool.render(job([`${i},0`])))));
    await vi.advanceTimersByTimeAsync(STALL_MS * 0.75 * 6 + 1);
    expect(await all).toEqual(["done", "done", "done"]);
    expect(pool.replaced).toBe(0);
    pool.close();
  });

  it("gives a fresh allowance when the silence ran out late because the page itself was stopped", async () => {
    vi.useFakeTimers();
    const pool = new RenderPool(1, () => fakeWorker(true), 1 << 26);
    void outcome(pool.render(job(["0,0"])));
    // A laptop asleep: the clock jumps while no timer could run.
    vi.setSystemTime(Date.now() + STALL_MS * 2);
    await vi.advanceTimersByTimeAsync(STALL_MS);
    expect(pool.replaced).toBe(0);
    await vi.advanceTimersByTimeAsync(STALL_MS);
    expect(pool.replaced).toBe(1);
    pool.close();
  });

  it("gives up at once when a worker cannot be started again", async () => {
    let made = 0;
    const pool = new RenderPool(1, () => { made += 1; if (made > 1) throw new Error("no workers here"); return fakeWorker(true); }, 1 << 26);
    const lost = outcome(pool.render(job(["0,0"])));
    await new Promise((r) => setTimeout(r, 0));
    (pool as unknown as { workers: WorkerLike[] }).workers[0].onerror?.({ message: "boom" } as ErrorEvent);
    expect(await lost).toMatch(/could not be started again \(no workers here\)/);
    await expect(pool.render(job(["0,0"]))).rejects.toThrow(/could not be started again/);
  });

  it("gives up, and says so, once workers keep stopping", async () => {
    vi.useFakeTimers();
    const pool = new RenderPool(1, () => fakeWorker(true), 1 << 26);
    const lost: Promise<string>[] = [];
    // Each job is tried twice, so each takes two workers.
    for (let k = 0; k < Math.ceil((REPLACE_MAX + 1) / 2); k++) {
      lost.push(outcome(pool.render(job(["0,0"]))));
      await vi.advanceTimersByTimeAsync(STALL_MS * 2);
    }
    expect(await Promise.all(lost)).toEqual(lost.map(() => "a render worker stopped answering"));
    expect(pool.replaced).toBe(REPLACE_MAX);
    await expect(pool.render(job(["0,0"]))).rejects.toThrow(/render workers keep stopping/);
    pool.close();
  });

  it("draws through real workers what the same jobs draw in place, and never moves the broker's bytes away", async () => {
    const kept: Uint8Array[] = [];
    const base = source();
    const src = { ...base, blocks: async (...a: Parameters<TileSource["blocks"]>) => { const got = await base.blocks(...a); kept.push(...got.values()); return got; } };
    const pool = new RenderPool(3, inProcess, 1 << 26);
    const viaPool = new SceneTiles(scene, regionAround(AT.lat, AT.lon), src, pool);
    const inPlace = new SceneTiles(scene, regionAround(AT.lat, AT.lon), source(), inline());
    for (const level of [11, 13, 13]) {
      const rect = rectAround(AT.lat, AT.lon, level);
      expect(Array.from((await viaPool.tile(rect, "true"))!)).toEqual(Array.from((await inPlace.tile(rect, "true"))!));
    }
    expect(viaPool.stats.inflations).toBe(viaPool.stats.fileTiles);
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.every((b) => b.byteLength > 0)).toBe(true);
    pool.close();
  });

  it("fails a job it could not send, and keeps working", async () => {
    let refuse = true;
    const pool = new RenderPool(1, () => inProcess(() => refuse), 1 << 26);
    const tiles = new SceneTiles(scene, regionAround(AT.lat, AT.lon), source(), pool);
    await expect(tiles.tile(rectAround(AT.lat, AT.lon, 13), "true")).rejects.toThrow(/cannot clone/);
    refuse = false;
    expect(await tiles.tile(rectAround(AT.lat, AT.lon, 13), "true")).not.toBeNull();
    pool.close();
  });

  it("leaves cores for the page", () => {
    expect(defaultPoolSize(2)).toBe(2);
    expect(defaultPoolSize(8)).toBe(4);
    expect(defaultPoolSize(5)).toBe(3);
  });
});

describe("the worker's boundary", () => {
  it("never fetches: every byte goes through the broker on the main thread", () => {
    const workerSide = ["worker.ts", "job.ts", "patch.ts", "decode.ts", "render.ts", "lru.ts", "grid.ts", "utm.ts", "bands.ts", "palette.ts", "choose.ts", "severity.ts"];
    const found = readdirSync("src/sentinel2").filter((f) => workerSide.includes(f));
    expect(found.sort()).toEqual([...workerSide].sort());
    for (const file of found) {
      // Comments are dropped, but only a // at a line's start or after a space, so a URL in a string is kept.
      const code = readFileSync(`src/sentinel2/${file}`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
      expect(code, file).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|importScripts|WebSocket|EventSource/);
    }
  });
});

describe("what one job may hold inflated", () => {
  it("refuses a job whose file tiles would inflate past the ceiling, before inflating any", async () => {
    // Four 2048 × 2048 tiles of four 16-bit samples: 128 MB inflated from a few bytes each (a deflate bomb's shape).
    const big = { file: "x.tif", width: 4096, height: 4096, tileWidth: 2048, tileHeight: 2048, samples: 4, bytesPerSample: 2 as const,
      predictor: 1 as const, nodata: 0, scale: 1, offset: 0, grid: new Float64Array(0),
      blocks: ["0,0", "1,0", "0,1", "1,1"].map((key) => ({ key, bytes: new Uint8Array(4) })) };
    await expect(new LocalRunner().render({ mode: "true", tilePx: 256, rasters: { visual: big } })).rejects.toThrow(/more than the \d+ MB one job may/);
    // Two file tiles at opposite corners of a 20,000 px file: little to inflate, but a window of 800 MB between them.
    const sparse = { ...big, width: 20_000, height: 20_000, tileWidth: 1024, tileHeight: 1024, samples: 1, bytesPerSample: 1 as const,
      blocks: ["0,0", "19,19"].map((key) => ({ key, bytes: new Uint8Array(4) })) };
    await expect(new LocalRunner().render({ mode: "true", tilePx: 256, rasters: { visual: sparse } })).rejects.toThrow(/window would take/);
    // The pool refuses it before sending a byte to a worker.
    const sent = vi.fn();
    const pool = new RenderPool(2, () => ({ postMessage: sent, terminate: vi.fn(), onmessage: null, onerror: null }), 1 << 26);
    await expect(pool.render({ mode: "true", tilePx: 256, rasters: { visual: big } })).rejects.toThrow(/one job may/);
    expect(sent.mock.calls.filter(([m]) => !("type" in m))).toEqual([]);
    pool.close();
  });
});
