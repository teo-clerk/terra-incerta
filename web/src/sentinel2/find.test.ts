import { deflateSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { WIDE_KM } from "./stac";
import { findPair, findScene } from "./find";
import { ASSET_PREFIX } from "./stac";
import type { CogHeader, CogLevel } from "./tiff";
import type { TileSource } from "./tiles";
import { toUtm, utmFromEpsg } from "./utm";

const ZONE = utmFromEpsg(32633)!;
const AT = { lat: 41.83, lon: 12.67 };
const centre = toUtm(AT.lat, AT.lon, ZONE);
const X0 = Math.round((centre.e - 54_900) / 20) * 20, Y0 = Math.round((centre.n + 54_900) / 20) * 20;
const WIDTHS = [5490, 2745, 1373, 687, 344];
const level = (width: number, tile: number): CogLevel => {
  const n = Math.ceil(width / tile) ** 2;
  return { width, height: width, tileWidth: tile, tileHeight: tile, samples: 1, bytesPerSample: 1, predictor: 1,
    offsets: Array(n).fill(4096), counts: Array(n).fill(1) };
};
const HEADER: CogHeader = { levels: WIDTHS.map((w, i) => level(w, i === 0 ? 512 : 256)), nodata: 0, headerEnd: 4000 };

type Painter = (e: number, n: number) => number;
const PAINT: Record<string, Painter> = {
  // Newest: cloud (9) everywhere.
  "20261109": () => 9,
  // Then a tile that covers only the eastern third of the place.
  "20261106": (e) => (e < centre.e + 3_000 ? 0 : 4),
  // Then clear ground (4) with a cloud shadow (3) in one corner and a little unclassified (7).
  "20261104": (e, n) => (e < centre.e - 7_000 && n > centre.n + 7_000 ? 3 : e > centre.e + 9_000 ? 7 : 4),
  "20261030": () => 4,
  // For a fire first reported on 5 November: clear after it, clear but too close before it, and clear on the
  // neighbouring tile of another pass.
  "20261108": () => 4,
  "20261103": () => 4,
  "20261101": () => 4,
  // The neighbouring tile of 6 November's pass: pixels only west of where 33TTG's stop.
  "20261106@32TQM": (e) => (e < centre.e + 3_000 ? 4 : 0),
  // September: thirteen days on the edge of a neighbouring orbit's swath (clear, but over the eastern third only),
  // then a clear day over all of it.
  ...Object.fromEntries(Array.from({ length: 13 }, (_, k) => [`202609${29 - k}`, (e: number) => (e < centre.e + 3_000 ? 0 : 4)])),
  "20260915": () => 4,
};
const EDGE_DAYS = Array.from({ length: 13 }, (_, k) => `202609${29 - k}`);

const href = (day: string, file: string, tile = "33TTG") =>
  `${ASSET_PREFIX}${tile.slice(0, 2)}/${tile[2]}/${tile.slice(3)}/2026/11/S2C_T${tile}_${day}T100000_L2A/${file}.tif`;
/** A catalogue item for "20261104", or "20261101@32TQM" on another tile. */
function item(spec: string) {
  const [day, tile = "33TTG"] = spec.split("@");
  const asset = (file: string, res: number) => ({
    href: href(day, file, tile), "proj:shape": [109_800 / res, 109_800 / res], "proj:transform": [res, 0, X0, 0, -res, Y0],
    "raster:bands": [{ nodata: 0 }],
  });
  return {
    id: `S2C_T${tile}_${day}T100000_L2A`, type: "Feature",
    properties: { datetime: `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}T10:00:00Z`, "eo:cloud_cover": 50, "proj:epsg": 32633, "grid:code": `MGRS-${tile}`,
      "s2:datatake_id": `GS2C_${day}T100000_000000_N05.13` },
    assets: { visual: asset("TCI", 10), scl: asset("SCL", 20) },
  };
}

function source(): TileSource & { read: string[] } {
  const read: string[] = [];
  return {
    read,
    header: async () => HEADER,
    peek: () => null,
    blocks: async (h, li, lvl, tiles) => {
      const [, tile, day] = /_T(\w{5})_(\d{8})T/.exec(h)!;
      read.push(day);
      const paint = PAINT[`${day}@${tile}`] ?? PAINT[day];
      const res = (20 * 5490) / lvl.width;
      return new Map(tiles.map(({ tx, ty }) => {
        const raw = new Uint8Array(lvl.tileWidth * lvl.tileHeight);
        for (let r = 0; r < lvl.tileHeight; r++) {
          for (let c = 0; c < lvl.tileWidth; c++) {
            const col = tx * lvl.tileWidth + c, row = ty * lvl.tileHeight + r;
            raw[r * lvl.tileWidth + c] = paint(X0 + (col + 0.5) * res, Y0 - (row + 0.5) * res);
          }
        }
        expect(li).toBeGreaterThanOrEqual(3); // the mask is read at a coarse overview, never at 20 m
        return [`${tx},${ty}`, new Uint8Array(deflateSync(raw))];
      }));
    },
  };
}

const catalogue = (days: string[], status = 200) =>
  vi.fn(async () => new Response(JSON.stringify({ type: "FeatureCollection", features: days.map(item) }), { status }));

/** A catalogue that answers each search with the scenes inside its time window, newest first. */
const archive = (specs: string[]) => vi.fn(async (_url: string, init: RequestInit) => {
  const [from, to] = (JSON.parse(init.body as string).datetime as string).split("/").map((t) => new Date(t).getTime());
  const inside = specs.filter((s) => { const t = new Date(item(s).properties.datetime).getTime(); return t >= from && t <= to; });
  return new Response(JSON.stringify({ type: "FeatureCollection", features: inside.map(item) }), { status: 200 });
});
const bodies = (f: ReturnType<typeof archive>) => f.mock.calls.map((c) => JSON.parse((c[1] as RequestInit).body as string));

describe("finding the picture for a place", () => {
  it("takes the newest scene clear over the place by its own cloud mask, and says how clear", async () => {
    const src = source();
    const fetchImpl = catalogue(["20261109", "20261106", "20261104", "20261030"]);
    const result = await findScene(AT.lat, AT.lon, new Date("2026-11-14T12:00:00Z"), src, { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result.kind).toBe("found");
    if (result.kind !== "found") return;
    expect(result.found.scene.id).toBe("S2C_T33TTG_20261104T100000_L2A");
    expect(result.found.coverage).toBe(1);
    expect(result.found.clear).toBeGreaterThan(0.8);
    expect(result.found.clear).toBeLessThan(1);
    expect(result.found.unclassified).toBeGreaterThan(0);
    expect(result.screened).toBe(3);
    expect(src.read).not.toContain("20261030"); // stops at the first day that qualifies
    const body = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.bbox).toEqual([result.found.region.west, result.found.region.south, result.found.region.east, result.found.region.north]);
  });

  it("joins the neighbouring tiles of one pass when each covers only part of the place", async () => {
    const result = await findScene(AT.lat, AT.lon, new Date("2026-11-14T12:00:00Z"), source(), {
      fetchImpl: catalogue(["20261109", "20261106", "20261106@32TQM", "20261104"]) as unknown as typeof fetch,
    });
    expect(result.kind).toBe("found");
    if (result.kind !== "found") return;
    // 6 November, not the older whole scene: the tile covering more first, then the one filling the rest.
    expect(result.found.scenes.map((x) => x.id)).toEqual(["S2C_T32TQM_20261106T100000_L2A", "S2C_T33TTG_20261106T100000_L2A"]);
    expect(result.found.scene).toBe(result.found.scenes[0]);
    expect(result.found.coverage).toBe(1);
  });

  it("searches each side of the antimeridian for a box across it, and lists a scene found on both once", async () => {
    const fetchImpl = catalogue(["20261104"]);
    await findScene(-16.8, 179.95, new Date("2026-11-14T12:00:00Z"), source(), { fetchImpl: fetchImpl as unknown as typeof fetch }).catch(() => null);
    const sent = fetchImpl.mock.calls.map((c) => JSON.parse(((c as unknown as [string, RequestInit])[1]).body as string).bbox as number[]);
    expect(sent).toHaveLength(2);
    expect(sent[0][2]).toBe(180);
    expect(sent[1][0]).toBe(-180);
    expect(sent.every(([w, , e]) => w < e && w >= -180 && e <= 180)).toBe(true);
  });

  it("asks the wider box for a page as many times longer as it is wider, since a pass lays more tiles over it", async () => {
    const fetchImpl = catalogue(["20261104"]);
    const now = new Date("2026-11-14T12:00:00Z"), init = { fetchImpl: fetchImpl as unknown as typeof fetch };
    await findScene(AT.lat, AT.lon, now, source(), init).catch(() => null);
    await findScene(AT.lat, AT.lon, now, source(), init, WIDE_KM).catch(() => null);
    const limits = fetchImpl.mock.calls.map((c) => JSON.parse(((c as unknown as [string, RequestInit])[1]).body as string).limit as number);
    expect(limits).toEqual([24, 72]);
  });

  it("refuses a cloud mask whose overview is not one byte per pixel, though its full level is", async () => {
    const odd: CogHeader = { ...HEADER, levels: HEADER.levels.map((l, i) => (i === HEADER.levels.length - 1 ? { ...l, samples: 3 } : l)) };
    const src = { ...source(), header: async () => odd };
    await expect(findScene(AT.lat, AT.lon, new Date("2026-11-14T12:00:00Z"), src, {
      fetchImpl: catalogue(["20261104"]) as unknown as typeof fetch,
    })).rejects.toThrow(/does not match/);
  });

  it("reads at most twelve masks of one day, however many scenes a catalogue answer lists for it", async () => {
    const tiles = Array.from({ length: 20 }, (_, k) => `20261104@33T${String.fromCharCode(65 + k)}G`);
    const src = source();
    await findScene(AT.lat, AT.lon, new Date("2026-11-14T12:00:00Z"), src, { fetchImpl: catalogue(tiles) as unknown as typeof fetch });
    expect(src.read.length).toBeLessThanOrEqual(12);
  });

  it("does not count a day that only grazes the place (the edge of another orbit's swath) as one of its six", async () => {
    const src = source();
    const result = await findScene(AT.lat, AT.lon, new Date("2026-09-30T12:00:00Z"), src, {
      fetchImpl: catalogue([...EDGE_DAYS.slice(0, 8), "20260915"]) as unknown as typeof fetch,
    });
    expect(result).toMatchObject({ kind: "found", found: { scene: { id: "S2C_T33TTG_20260915T100000_L2A" } }, screened: 9 });
  });

  it("still looks at no more than twelve days, however many graze the place", async () => {
    const src = source();
    const result = await findScene(AT.lat, AT.lon, new Date("2026-09-30T12:00:00Z"), src, {
      fetchImpl: catalogue([...EDGE_DAYS, "20260915"]) as unknown as typeof fetch,
    });
    expect(result).toMatchObject({ kind: "none", screened: 12 });
    expect(new Set(src.read).size).toBe(12);
  });

  it("says when nothing in the window is clear enough", async () => {
    const result = await findScene(AT.lat, AT.lon, new Date("2026-11-14T12:00:00Z"), source(), {
      fetchImpl: catalogue(["20261109", "20261106"]) as unknown as typeof fetch,
    });
    expect(result).toMatchObject({ kind: "none", screened: 2, listed: 2 });
  });

  it("refuses an answer too large to be a page of 24 scenes, stated or not, and never follows a redirect", async () => {
    const big = vi.fn(async () => new Response("{}", { status: 200, headers: { "content-length": String(50 * 1024 * 1024) } }));
    await expect(findScene(AT.lat, AT.lon, new Date(), source(), { fetchImpl: big as unknown as typeof fetch })).rejects.toThrow(/larger than/);
    expect((big.mock.calls[0] as unknown as [string, RequestInit])[1]).toMatchObject({ redirect: "error", credentials: "omit" });
    const endless = vi.fn(async () => new Response(new ReadableStream<Uint8Array>({
      pull(c) { c.enqueue(new Uint8Array(1024 * 1024).fill(32)); },
    }), { status: 200 }));
    await expect(findScene(AT.lat, AT.lon, new Date(), source(), { fetchImpl: endless as unknown as typeof fetch })).rejects.toThrow(/larger than/);
  });

  it("asks the catalogue again when the connection drops, rather than calling the archive unreadable", async () => {
    const answers = catalogue(["20261104"]);
    let drops = 2;
    const flaky = vi.fn(async () => {
      if (drops-- > 0) throw new TypeError("Failed to fetch");
      return answers();
    });
    const result = await findScene(AT.lat, AT.lon, new Date("2026-11-14T12:00:00Z"), source(), { fetchImpl: flaky as unknown as typeof fetch, retryDelayMs: () => 0 });
    expect(result.kind).toBe("found");
    expect(flaky).toHaveBeenCalledTimes(3);
  });

  it("skips a scene whose cloud mask cannot be read, rather than giving up on the place", async () => {
    const src = source();
    const flaky: TileSource = { ...src, header: async (h) => { if (h.includes("20261104")) throw new Error("404"); return HEADER; } };
    const result = await findScene(AT.lat, AT.lon, new Date("2026-11-14T12:00:00Z"), flaky, {
      fetchImpl: catalogue(["20261109", "20261104", "20261030"]) as unknown as typeof fetch,
    });
    expect(result.kind).toBe("found");
    if (result.kind === "found") {
      expect(result.found.scene.id).toBe("S2C_T33TTG_20261030T100000_L2A");
      expect(result.skipped).toBe(1);
    }
  });

  it("names the failure when no scene's cloud mask could be read at all, rather than calling them all cloudy", async () => {
    const broken: TileSource = { ...source(), header: async () => { throw new Error("the archive answered 200, not 206"); } };
    await expect(findScene(AT.lat, AT.lon, new Date("2026-11-14T12:00:00Z"), broken, {
      fetchImpl: catalogue(["20261109", "20261104"]) as unknown as typeof fetch,
    })).rejects.toThrow(/answered 200/);
  });

  it("asks nothing for a place beyond the archive's 85°, where the box would fold over the pole", async () => {
    const fetchImpl = catalogue(["20261104"]);
    const result = await findScene(-89, 0, new Date("2026-11-14T12:00:00Z"), source(), { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result).toMatchObject({ kind: "none", listed: 0 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("names the catalogue when it fails", async () => {
    await expect(findScene(AT.lat, AT.lon, new Date(), source(), { fetchImpl: catalogue([], 503) as unknown as typeof fetch })).rejects.toThrow(/catalogue answered 503/);
  });
});

describe("finding a fire's pictures, before and after", () => {
  const FIRST = new Date("2026-11-05T00:00:00Z"), NOW = new Date("2026-11-14T12:00:00Z");
  const ALL = ["20261109", "20261108", "20261104", "20261103", "20261101@32TQM", "20261030"];

  it("pairs the newest clear picture since the first report with the newest clear one on the same tile from before it", async () => {
    const fetchImpl = archive(ALL);
    const result = await findPair(AT.lat, AT.lon, FIRST, NOW, source(), { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result.kind).toBe("found");
    if (result.kind !== "found") return;
    // 9 November is cloudy; 3 and 4 November are within two days of the report; 1 November is another tile.
    expect(result.after.scene.id).toBe("S2C_T33TTG_20261108T100000_L2A");
    expect(result.before.scene.id).toBe("S2C_T33TTG_20261030T100000_L2A");
    expect(result.before.scene.gridCode).toBe(result.after.scene.gridCode);
    const [a, b] = bodies(fetchImpl);
    expect(a.datetime).toBe("2026-11-05T00:00:00Z/2026-11-14T12:00:00Z");
    expect(b.datetime).toBe("2026-09-06T00:00:00Z/2026-11-03T00:00:00Z");
    expect(b.bbox).toEqual(a.bbox); // the same box is sent twice
    expect(a.query).toBeUndefined();
    expect(b.query).toEqual({ "grid:code": { eq: "MGRS-33TTG" } }); // the second asks for the after picture's tile only
    expect(result.listed).toEqual({ after: 2, before: 2 });
  });

  it("says no picture since the first report is clear, without searching before it", async () => {
    const src = source();
    const fetchImpl = archive(["20261109", "20261030"]);
    const result = await findPair(AT.lat, AT.lon, FIRST, NOW, src, { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result).toMatchObject({ kind: "none", missing: "after", listed: { after: 1, before: 0 } });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(src.read).not.toContain("20261030");
  });

  it("says when no picture from before is clear on the same tile", async () => {
    const result = await findPair(AT.lat, AT.lon, FIRST, NOW, source(), { fetchImpl: archive(["20261108", "20261101@32TQM"]) as unknown as typeof fetch });
    expect(result).toMatchObject({ kind: "none", missing: "before" });
  });

  it("refuses a picture before in another projection, or dated outside the window it was asked for", async () => {
    const mixed = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string);
      const after = !body.query;
      // The catalogue answers both searches with everything: the dates and projections are checked, not trusted.
      const features = after ? [item("20261108"), item("20261030")] : [{ ...item("20261030"), properties: { ...item("20261030").properties, "proj:epsg": 32632 } }, item("20261108")];
      return new Response(JSON.stringify({ type: "FeatureCollection", features }), { status: 200 });
    });
    const result = await findPair(AT.lat, AT.lon, FIRST, NOW, source(), { fetchImpl: mixed as unknown as typeof fetch });
    expect(result).toMatchObject({ kind: "none", missing: "before" });
  });

  it("asks nothing so far north that the box would fold over the pole", async () => {
    const fetchImpl = archive(ALL);
    const result = await findPair(89.9, 12, FIRST, NOW, source(), { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result).toMatchObject({ kind: "none", missing: "after" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("asks nothing for a first report the clock has not reached", async () => {
    const fetchImpl = archive(ALL);
    const result = await findPair(AT.lat, AT.lon, new Date(NOW.getTime() + 86_400_000), NOW, source(), { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result).toMatchObject({ kind: "none", missing: "after" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
