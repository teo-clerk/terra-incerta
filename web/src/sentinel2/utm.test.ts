import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fromUtm, toUtm, utmFromEpsg } from "./utm";

type Vector = { lat: number; lon: number; epsg: number; e: number; n: number };
const { points } = JSON.parse(readFileSync("src/sentinel2/fixtures/utm.json", "utf8")) as { points: Vector[] };

describe("UTM, against pyproj", () => {
  it("reads the zone and hemisphere from a WGS 84 / UTM EPSG code, and nothing else", () => {
    expect(utmFromEpsg(32633)).toEqual({ zone: 33, south: false });
    expect(utmFromEpsg(32720)).toEqual({ zone: 20, south: true });
    for (const bad of [32600, 32661, 32700, 32761, 4326, 3857, Number.NaN]) expect(utmFromEpsg(bad)).toBeNull();
  });

  it.each(points)("projects $lat, $lon into EPSG:$epsg within a millimetre", (v) => {
    const z = utmFromEpsg(v.epsg)!;
    const { e, n } = toUtm(v.lat, v.lon, z);
    expect(Math.abs(e - v.e)).toBeLessThan(1e-3);
    expect(Math.abs(n - v.n)).toBeLessThan(1e-3);
  });

  it.each(points)("inverts EPSG:$epsg back to $lat, $lon within a millimetre", (v) => {
    const { lat, lon } = fromUtm(v.e, v.n, utmFromEpsg(v.epsg)!);
    expect(Math.abs(lat - v.lat) * 111_320).toBeLessThan(1e-3);
    const dLon = ((lon - v.lon + 540) % 360) - 180;
    expect(Math.abs(dLon) * 111_320 * Math.cos((v.lat * Math.PI) / 180)).toBeLessThan(1e-3);
  });

  it("measures longitude from the zone's central meridian across the antimeridian", () => {
    const z = utmFromEpsg(32760)!; // central meridian 177° E
    const west = toUtm(-16.8, 179.9, z);
    const across = toUtm(-16.8, -179.9, z); // 0.2° further east, written as a western longitude
    expect(across.e - west.e).toBeGreaterThan(20_000);
    expect(across.e - west.e).toBeLessThan(22_000);
  });

  it("reads a longitude past 180° (a box over the date line, kept continuous) as the same place written west", () => {
    for (const epsg of [32760, 32701]) {
      const z = utmFromEpsg(epsg)!;
      const past = toUtm(-16.8, 180.05, z), west = toUtm(-16.8, -179.95, z);
      expect(Math.abs(past.e - west.e)).toBeLessThan(1e-6);
      expect(Math.abs(past.n - west.n)).toBeLessThan(1e-6);
    }
  });
});
