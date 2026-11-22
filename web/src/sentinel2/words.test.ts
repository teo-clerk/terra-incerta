import { describe, expect, it } from "vitest";
import { areaRows, boxSentText, meterText, pairAskText, pairDatesText, pairNoneText, percentText, readingText, servedText, sizeText } from "./words";

describe("the picture's numbers in words", () => {
  it("writes sizes as the Network panel does", () => {
    expect(sizeText(512)).toBe("512 B");
    expect(sizeText(420_400)).toBe("420 kB");
    expect(sizeText(3_612_000)).toBe("3.6 MB");
    expect(sizeText(259_573_664)).toBe("260 MB");
    expect(sizeText(1_230_000_000)).toBe("1.2 GB");
  });

  it("never rounds a little cloud away", () => {
    expect(percentText(0.996)).toBe("99 %");
    expect(percentText(1)).toBe("100 %");
    expect(percentText(0.874)).toBe("87 %");
  });

  it("says the finest detail drawn so far", () => {
    expect(servedText(null, 10)).toBeNull();
    expect(servedText(10, 10)).toBe("finest drawn so far: the full 10 m pixels");
    expect(servedText(39.98, 10)).toBe("finest drawn so far: 40 m averages of the 10 m pixels (zoom in for more)");
  });
});

describe("the box a search sends", () => {
  it("is written so a reader can check it, in every hemisphere", async () => {
    const { boxText } = await import("./words");
    expect(boxText({ west: 12.35, south: 41.8, east: 12.65, north: 42 })).toBe("41.80–42.00° N, 12.35–12.65° E");
    expect(boxText({ west: -63.1, south: -10.45, east: -62.8, north: -10.25 })).toBe("10.25–10.45° S, 62.80–63.10° W");
    // Over the date line the box runs on past 180°: read as east of it to west of it.
    expect(boxText({ west: 179.85, south: -16.9, east: 180.05, north: -16.7 })).toBe("16.70–16.90° S, 179.85° E–179.95° W");
    expect(boxText({ west: -0.1, south: -0.1, east: 0.15, north: 0.1 })).toBe("0.10° S–0.10° N, 0.10° W–0.15° E");
  });

  it("says which box each place sends, and the wider one for the place widened", () => {
    expect(boxSentText(false)).toBe("a box about 20 km across");
    expect(boxSentText(true)).toBe("a box about 20 km across (60 km for this one, widened)");
  });
});

describe("the value under the cursor, in words", () => {
  const band = { scale: 0.0001, offset: -0.1 };
  const bands = { red: band, nir: band, nir08: band, swir22: band };
  it("gives NDVI with the pixel size and what the scene's mask calls the ground", () => {
    expect(readingText("vegetation", { values: { red: [1500], nir: [5500], scl: [4] }, resM: { red: 10, nir: 10, scl: 20 }, nodata: {} }, bands))
      .toBe("NDVI 0.80 · 10 m pixel · vegetation, by the scene's mask");
  });

  it("gives no index where the mask has no evidence of the ground, and says why", () => {
    expect(readingText("vegetation", { values: { red: [1500], nir: [5500], scl: [9] }, resM: { red: 10, nir: 10, scl: 20 }, nodata: {} }, bands))
      .toBe("No reading: cloud, high probability, by the scene's mask");
  });

  it("gives the three infrared reflectances", () => {
    expect(readingText("infrared", { values: { swir22: [4000], nir08: [2000], red: [1500] }, resM: { swir22: 20, nir08: 20, red: 20 }, nodata: {} }, bands))
      .toBe("Reflectance: shortwave infrared 0.30 · near-infrared 0.10 · red 0.05 · 20 m pixel");
  });

  it("gives only the mask's word in true colour, with the mask's pixel size", () => {
    expect(readingText("true", { values: { scl: [6] }, resM: { scl: 160 }, nodata: {} }, bands)).toBe("The scene's mask: water (160 m mask pixel)");
  });

  it("takes no data from each file's own header, not an assumed zero", () => {
    const reading = { values: { red: [7], nir: [5500], scl: [4] }, resM: { red: 10, nir: 10, scl: 20 }, nodata: { red: 7 } };
    expect(readingText("vegetation", reading, bands)).toBe("No data here in this scene");
  });

  it("says when the point is off the picture", () => {
    expect(readingText("vegetation", { values: { red: [0], nir: [0], scl: [0] }, resM: { red: 10, nir: 10, scl: 20 }, nodata: {} }, bands)).toBe("No data here in this scene");
    expect(readingText("vegetation", { values: { scl: [4] }, resM: { scl: 20 }, nodata: {} }, bands)).toBe("Not read yet at this point: zoom in or wait");
  });
});

describe("burn severity under the cursor, in words", () => {
  const bands = { nir08: { scale: 0.0001, offset: -0.1 }, swir22: { scale: 0.0001, offset: -0.1 } };
  const at = (nir08: number, swir22: number, scl: number) => ({ values: { nir08: [nir08], swir22: [swir22], scl: [scl] }, resM: { nir08: 20, swir22: 20, scl: 20 }, nodata: {} });
  const vegetated = at(4500, 1800, 4), burnt = at(2000, 4000, 5);

  it("gives the drop in burn ratio, its class and the pixel size", () => {
    expect(readingText("severity", burnt, bands, { reading: vegetated, bands })).toBe("dNBR 1.13 · High severity · 20 m pixel");
    expect(readingText("severity", vegetated, bands, { reading: vegetated, bands })).toBe("dNBR 0.00 · Unburned · 20 m pixel");
  });

  it("says which picture's mask has no evidence, and what is not measured", () => {
    expect(readingText("severity", burnt, bands, { reading: at(4500, 1800, 9), bands })).toBe("No reading: cloud, high probability in the picture before");
    expect(readingText("severity", at(2000, 4000, 6), bands, { reading: vegetated, bands })).toBe("Not measured here: water in the picture after");
  });

  it("waits for the picture before to be read", () => {
    expect(readingText("severity", burnt, bands)).toBe("Not read yet at this point: zoom in or wait");
  });
});

describe("a fire's two pictures in words", () => {
  it("says when each was taken against the first report", () => {
    const before = new Date("2026-10-30T10:00:00Z"), after = new Date("2026-11-08T10:00:00Z"), first = new Date("2026-11-05T03:00:00Z");
    expect(pairDatesText(before, after, first)).toBe("9 days apart: 6 days before the first report and 3 days after it.");
    expect(pairDatesText(before, new Date("2026-11-05T10:00:00Z"), first)).toBe("6 days apart: 6 days before the first report and the same day.");
  });

  it("lists the area of each class over the box, burned classes first, leaving out empty ones", () => {
    const rows = areaRows({ byClass: [0, 0, 300, 10, 0, 20, 70], noEvidence: 80, notMeasured: 20, samples: 500 }, 500);
    expect(rows.map((r) => [r.label, r.km2])).toEqual([["High", 70], ["Moderate-high", 20], ["Low", 10], ["Unburned", 300]]);
  });
});

describe("the byte meter", () => {
  it("sets the bytes streamed against the size of the files they came from", () => {
    expect(meterText(4_600_000, [260_000_000, 30_000_000], 19)).toBe("4.6 MB streamed out of 290 MB in 2 files · 19 tiles drawn in your browser");
    expect(meterText(120_000, [124_000], 1)).toBe("120 kB streamed out of a 124 kB file · 1 tile drawn in your browser");
  });

  it("leaves the files out when the catalogue did not give every size", () => {
    expect(meterText(4_600_000, [260_000_000, 0], 0)).toBe("4.6 MB streamed · 0 tiles drawn in your browser");
  });
});

describe("the pair's question and its answers of none", () => {
  it("says what is sent and to whom, with the box", () => {
    const t = pairAskText("41.80° to 42.00° N, 12.35° to 12.65° E");
    expect(t).toContain("Element 84 Earth Search receives a box about 20 km across around its last report (41.80° to 42.00° N, 12.35° to 12.65° E) and the two date ranges;");
    expect(t).toContain("it and Amazon's archive see your IP address");
  });

  it("tells nothing listed from nothing clear, after and before", () => {
    expect(pairNoneText({ missing: "after", screened: 0, listed: { before: 4, after: 0 } })).toMatch(/^The Sentinel-2 archive lists no picture of here taken since the first report yet/);
    expect(pairNoneText({ missing: "after", screened: 5, listed: { before: 4, after: 7 } })).toMatch(/^No Sentinel-2 picture since the first report is clear enough here yet: 7 listed, 5 cloud masks read\./);
    expect(pairNoneText({ missing: "before", screened: 5, listed: { before: 3, after: 2 } })).toBe(
      "No clear picture of the same tile from the 60 days before the first report (3 listed), so there is nothing to compare the picture after with.");
  });
});
