import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { preferNhc, classWords, coneAlpha, cycloneShownAt, decodeCyclones, forecastShownAt, isCycloneRecords, positionAt, trackUpTo, windWords, type CycloneRecord } from "./cyclone";

const file = JSON.parse(readFileSync(new URL("../../public/data/feeds/cyclones-gdacs.json", import.meta.url), "utf8")) as { records: unknown };
const H = 3_600_000;
const T0 = Date.UTC(2026, 10, 21, 6);
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
const point = (h: number, lon: number, lat: number, cls = "TS") => ({ at: iso(T0 + h * H), lon, lat, class: cls });
const record = (over: Partial<CycloneRecord> = {}): CycloneRecord => ({
  id: "gdacs-1001350", name: "XAVIER-26", title: "Tropical Cyclone XAVIER-26", alert: "green", countries: "Cook Islands",
  agency: "JTWC", lat: -10.5, lon: -165.2, max_wind_kmh: 241, severity: null, issued: iso(T0 + 24 * H),
  track: [point(0, -161, -8.5, "HU"), point(12, -162.6, -8.9, "HU"), point(24, -164, -9.6)],
  forecast: [point(36, -165.2, -10.5), point(48, -166, -11.2, "TD")],
  cone: [[[[-164, -9], [-166.5, -10.4], [-166.3, -12.1], [-164, -9]]]], report: "https://www.gdacs.org/report.aspx?eventid=1001350&episodeid=20&eventtype=TC",
  ...over,
});

describe("reading a cyclones file", () => {
  it("accepts the committed GDACS sample", () => {
    expect(isCycloneRecords(file.records)).toBe(true);
    expect(decodeCyclones(file.records as CycloneRecord[], "GDACS").some((c) => c.cone)).toBe(true);
  });

  it("refuses times out of order, a place off the Earth, an open cone ring or a link that is not https", () => {
    expect(isCycloneRecords([record()])).toBe(true);
    expect(isCycloneRecords([record(), record()])).toBe(false); // ids are unique within a file
    expect(isCycloneRecords([record({ forecast: [point(20, -165, -10)] })])).toBe(false);
    expect(isCycloneRecords([record({ track: [point(0, -161, -95)] })])).toBe(false);
    expect(isCycloneRecords([record({ cone: [[[[-164, -9], [-166.5, -10.4], [-166.3, -12.1], [-165, -9]]]] })])).toBe(false);
    expect(isCycloneRecords([record({ report: "javascript:alert(1)" })])).toBe(false);
    expect(isCycloneRecords([record({ id: "gdacs 1" })])).toBe(false);
  });

  it("keys each by its name, as EONET's storm titles hold it", () => {
    expect(decodeCyclones([record()], "GDACS")[0].key).toBe("xavier");
  });

  it("cleans the file's words before they are printed: no control or direction-override characters, and short", () => {
    const [c] = decodeCyclones([record({ agency: "JT\u202eWC\u0007", name: "XAV\u200fIER-26", countries: "Fiji\n\nTonga", title: null })], "GDACS");
    expect(c.agency).toBe("JT WC");
    expect(c.name).toBe("XAV IER-26");
    expect(c.countries).toBe("Fiji Tonga");
    expect(c.title).toBeNull();
    // A long list of countries is kept whole, up to what the file may hold.
    const many = "Philippines, Taiwan, China, Vietnam, Laos, Thailand, Myanmar, Bangladesh, India";
    expect(decodeCyclones([record({ countries: many })], "GDACS")[0].countries).toBe(many);
  });
});

describe("a cyclone at the clock's time", () => {
  const [c] = decodeCyclones([record()], "GDACS");
  it("is drawn from its first track point to its last forecast point", () => {
    expect(cycloneShownAt(c, T0 - 1, T0)).toBe(false);
    expect(cycloneShownAt(c, T0, T0)).toBe(true);
    expect(cycloneShownAt(c, T0 + 48 * H, T0)).toBe(true);
    expect(cycloneShownAt(c, T0 + 48 * H + 1, T0)).toBe(false);
  });

  it("without a track, within a day of its file's time", () => {
    const [bare] = decodeCyclones([record({ track: [], forecast: [], cone: null, issued: null })], "GDACS");
    expect(cycloneShownAt(bare, T0 + 23 * H, T0)).toBe(true);
    expect(cycloneShownAt(bare, T0 + 25 * H, T0)).toBe(false);
  });

  it("sits on its track up to the forecast's issue, then stays at the last analysed point", () => {
    const mid = positionAt(c, T0 + 6 * H);
    expect(mid.lon).toBeCloseTo(-161.8, 5);
    expect(mid.lat).toBeCloseTo(-8.7, 5);
    expect(positionAt(c, T0 + 40 * H)).toEqual({ lon: -164, lat: -9.6 });
  });

  it("draws only the track up to the clock before the forecast was issued", () => {
    expect(trackUpTo(c, T0 + 6 * H).length).toBe(2);
    expect(trackUpTo(c, T0 + 30 * H).length).toBe(3);
    expect(forecastShownAt(c, T0 + 23 * H)).toBe(false);
    expect(forecastShownAt(c, T0 + 24 * H)).toBe(true);
  });

  it("fades its cone as the forecast ages", () => {
    expect(coneAlpha(c, T0 + 24 * H)).toBe(1);
    expect(coneAlpha(c, T0 + 24 * H + 10 * 24 * H)).toBeLessThan(1);
  });
});

describe("two sources describing one storm", () => {
  it("keeps NHC's and drops GDACS's when the names agree and they are within 500 km", () => {
    const [g] = decodeCyclones([record({ id: "gdacs-1", name: "MILTON-24" })], "GDACS");
    const [n] = decodeCyclones([record({ id: "nhc-al142024", name: "Milton", track: [point(24, -166, -10)] })], "NHC");
    const [far] = decodeCyclones([record({ id: "nhc-ep102024", name: "Milton", track: [point(24, -120, 15)] })], "NHC");
    expect(preferNhc([g, n]).map((c) => c.id)).toEqual(["nhc-al142024"]);
    expect(preferNhc([g, far]).map((c) => c.id)).toEqual(["gdacs-1", "nhc-ep102024"]);
  });

  it("compares them at the same moment: a day-old GDACS point is matched to where NHC had the storm then", () => {
    const [g] = decodeCyclones([record({ id: "gdacs-2", name: "FAST-24", track: [point(0, -60, 20)] })], "GDACS");
    // NHC's storm was at GDACS's point then and has since moved about 900 km.
    const [n] = decodeCyclones([record({ id: "nhc-al152024", name: "Fast", track: [point(0, -60, 20), point(24, -52, 22)] })], "NHC");
    expect(preferNhc([g, n]).map((c) => c.id)).toEqual(["nhc-al152024"]);
  });
});

describe("a cyclone in words", () => {
  it("names its strength and its winds", () => {
    expect(classWords("TS")).toBe("tropical storm");
    expect(classWords("HU")).toBe("hurricane strength");
    expect(classWords(null)).toBe("strength not stated");
    expect(windWords(241)).toBe("winds up to 241 km/h (130 kn)");
  });
});
