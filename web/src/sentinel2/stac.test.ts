import { describe, expect, it } from "vitest";
import { ASSET_PREFIX, BOX_KM, parseScenes, regionAround, regionParts, searchBody, WIDE_KM } from "./stac";

const DIR = `${ASSET_PREFIX}33/T/TG/2026/10/S2C_T33TTG_20261031T100136_L2A`;
const band = (file: string, res: number, size: number, scaled = true) => ({
  href: `${DIR}/${file}.tif`,
  "proj:shape": [109800 / res, 109800 / res],
  "proj:transform": [res, 0, 199980, 0, -res, 4700040],
  "raster:bands": [scaled ? { nodata: 0, data_type: "uint16", scale: 0.0001, offset: -0.1 } : { nodata: 0, data_type: "uint8" }],
  "file:size": size,
});
function item(over: Record<string, unknown> = {}) {
  return {
    type: "Feature",
    id: "S2C_T33TTG_20261031T100136_L2A",
    geometry: { type: "Polygon", coordinates: [[[11.35, 42.39], [11.41, 41.41], [12.72, 41.44], [12.69, 42.43], [11.35, 42.39]]] },
    properties: {
      datetime: "2026-10-31T10:09:09.059000Z", platform: "sentinel-2c", "eo:cloud_cover": 3.13, "proj:epsg": 32633,
      "grid:code": "MGRS-33TTG", "s2:datatake_id": "GS2C_20261031T100141_011246_N05.13",
    },
    assets: {
      visual: { ...band("TCI", 10, 259_573_664, false), "raster:bands": [{ nodata: 0 }, { nodata: 0 }, { nodata: 0 }] },
      red: band("B04", 10, 181_419_576), nir: band("B08", 10, 190_000_000), nir08: band("B8A", 20, 46_000_000),
      swir22: band("B12", 20, 45_710_634), scl: band("SCL", 20, 1_770_600, false),
    },
    ...over,
  };
}

describe("the region a scene is asked for", () => {
  it("is a square about 20 km across, snapped outward to 0.05° so the exact point is never sent", () => {
    const r = regionAround(41.8331, 12.6744);
    for (const v of [r.west, r.south, r.east, r.north]) expect(String(v)).toMatch(/^-?\d+(\.\d{1,2})?$/);
    expect([r.west, r.south, r.east, r.north]).toEqual([12.55, 41.74, 12.8, 41.93].map((v) => expect.closeTo(v, 0.06)));
    expect(r.west).toBeLessThan(12.6744 - 0.1);
    expect(r.east).toBeGreaterThan(12.6744 + 0.1);
    expect(r.north - r.south).toBeGreaterThanOrEqual(0.15);
    expect(r.north - r.south).toBeLessThanOrEqual(0.3);
    expect(regionParts(r)).toEqual([r]);
  });

  it("keeps a box over the antimeridian whole, its longitudes running on past 180°, and splits it only into two parts", () => {
    const r = regionAround(-16.8, 179.95);
    expect(r.west).toBeLessThan(179.95);
    expect(r.east).toBeGreaterThan(180);
    expect(r.east - r.west).toBeCloseTo(regionAround(-16.8, 170).east - regionAround(-16.8, 170).west, 1);
    expect(regionAround(-16.8, -179.95)).toEqual(regionAround(-16.8, 180.05)); // the same place, written west
    expect(regionParts(r)).toEqual([
      { west: r.west, south: r.south, east: 180, north: r.north },
      { west: -180, south: r.south, east: Number((r.east - 360).toFixed(2)), north: r.north },
    ]);
  });

  it("makes a wider box three times across, for the wider view", () => {
    const narrow = regionAround(41.9, 12.5), wide = regionAround(41.9, 12.5, WIDE_KM);
    expect(WIDE_KM / BOX_KM).toBe(3);
    expect((wide.north - wide.south) / (narrow.north - narrow.south)).toBeGreaterThan(2.5);
    expect((wide.north - wide.south) / (narrow.north - narrow.south)).toBeLessThan(3.5);
  });

  it("asks the catalogue for that box over a window of days, newest first", () => {
    const r = regionAround(41.83, 12.67);
    const body = searchBody(r, new Date("2026-08-01T00:00:00Z"), new Date("2026-11-14T12:00:00Z")) as Record<string, unknown>;
    expect(body.collections).toEqual(["sentinel-2-c1-l2a"]);
    expect(body.bbox).toEqual([r.west, r.south, r.east, r.north]);
    expect(body.datetime).toBe("2026-08-01T00:00:00Z/2026-11-14T12:00:00Z");
    expect(body.sortby).toEqual([{ field: "properties.datetime", direction: "desc" }]);
  });
});

describe("reading the catalogue's answer, which is external data", () => {
  it("keeps what the page needs from a scene", () => {
    const [s] = parseScenes({ type: "FeatureCollection", features: [item()] }).scenes;
    expect(s.id).toBe("S2C_T33TTG_20261031T100136_L2A");
    expect(s.satellite).toBe("Sentinel-2C");
    expect(s.taken.toISOString()).toBe("2026-10-31T10:09:09.059Z");
    expect(s.zone).toEqual({ zone: 33, south: false });
    expect(s.gridCode).toBe("MGRS-33TTG");
    expect(s.datatake).toBe("GS2C_20261031T100141_011246_N05.13");
    expect(s.assets.red).toMatchObject({ affine: { x0: 199980, y0: 4700040, res: 10 }, width: 10980, scale: 0.0001, offset: -0.1, fileSize: 181_419_576 });
    expect(s.assets.visual).toMatchObject({ scale: 1, offset: 0 });
    expect(s.assets.scl?.affine.res).toBe(20);
  });

  it("skips a scene whose files are not where Earth Search keeps them, or whose fields do not check out", () => {
    const foreign = item({ assets: { ...item().assets, visual: { ...item().assets.visual, href: "https://example.org/TCI.tif" } } });
    const climbing = item({ assets: { ...item().assets, scl: { ...item().assets.scl, href: `${ASSET_PREFIX}../../secret.tif` } } });
    const badId = item({ id: "S2C_<script>" });
    const badEpsg = item({ properties: { ...item().properties, "proj:epsg": 4326 } });
    const rotated = item({ assets: { ...item().assets, red: { ...item().assets.red, "proj:transform": [10, 1, 0, 0, -10, 0] } } });
    const oddScale = item({ assets: { ...item().assets, red: { ...item().assets.red, "raster:bands": [{ scale: 2, offset: 0 }] } } });
    const oddCloud = item({ properties: { ...item().properties, "eo:cloud_cover": 140 } });
    // A pixel no Sentinel-2 file has (a denormal size would make every window the whole file), and an origin off the Earth.
    const tinyPixel = item({ assets: { ...item().assets, scl: { ...item().assets.scl, "proj:transform": [1e-300, 0, 199980, 0, -1e-300, 4700040] } } });
    const farOrigin = item({ assets: { ...item().assets, scl: { ...item().assets.scl, "proj:transform": [20, 0, 1e12, 0, -20, 4700040] } } });
    const { scenes, skipped } = parseScenes({ features: [foreign, climbing, badId, badEpsg, rotated, oddScale, oddCloud, tinyPixel, farOrigin, item()] });
    expect(scenes).toHaveLength(1);
    expect(skipped).toBe(9);
  });

  it("keeps a scene whose pass is named oddly, but never joins it with another (its pass is taken as unknown)", () => {
    for (const odd of ["anything", "", 7, "GS2C_20261031T100141_011246_N05.13 ", "GS2C_20261031_N05.13"]) {
      const it0 = item();
      const [s] = parseScenes({ features: [{ ...it0, properties: { ...it0.properties, "s2:datatake_id": odd } }] }).scenes;
      expect(s.datatake, String(odd)).toBeNull();
    }
  });

  it("reads no more scenes than one page holds, however many are sent", () => {
    const { scenes, skipped } = parseScenes({ features: Array.from({ length: 500 }, () => item()) });
    expect(scenes.length + skipped).toBe(48);
  });

  it("refuses an answer that is not a feature collection at all", () => {
    expect(() => parseScenes({ error: "nope" })).toThrow(/catalogue/);
    expect(() => parseScenes(null)).toThrow(/catalogue/);
  });
});

describe("asking for one tile's scenes", () => {
  it("filters by the tile's grid code when one is given, and only a well-formed one", () => {
    const box = { west: 12.35, south: 41.8, east: 12.65, north: 42 };
    const from = new Date("2026-09-06T00:00:00Z"), to = new Date("2026-11-03T00:00:00Z");
    expect(searchBody(box, from, to, 24, "MGRS-33TTG")).toMatchObject({ query: { "grid:code": { eq: "MGRS-33TTG" } } });
    expect(searchBody(box, from, to, 24, "MGRS-33TTG\"}")).not.toHaveProperty("query");
    expect(searchBody(box, from, to, 24)).not.toHaveProperty("query");
  });
});
