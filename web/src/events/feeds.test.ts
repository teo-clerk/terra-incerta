import { describe, expect, it } from "vitest";
import { parseEonet } from "./eonet";
import { parseUsgs } from "./usgs";

const storm = {
  id: "EONET_26401",
  title: "Typhoon Cempaka",
  categories: [{ id: "severeStorms", title: "Severe Storms" }],
  sources: [{ id: "JTWC", url: "https://www.metoc.navy.mil/jtwc/products/wp3126.tcw" }, { id: "X", url: "javascript:alert(1)" }],
  geometry: [
    { date: "2026-11-08T00:00:00Z", type: "Point", coordinates: [140.1, 12.5], magnitudeValue: 35, magnitudeUnit: "kts" },
    { date: "2026-11-07T00:00:00Z", type: "Point", coordinates: [142.0, 11.0], magnitudeValue: 25, magnitudeUnit: "kts" },
  ],
};

describe("reading the EONET feed", () => {
  it("keeps an event's track oldest first, names its sources and drops links that are not https", () => {
    const [e] = parseEonet({ events: [storm] });
    expect(e).toMatchObject({ id: "eonet-EONET_26401", feed: "EONET", kind: "storm", title: "Typhoon Cempaka", depthKm: null, tsunami: false });
    expect(e.reports.map((r) => r.lon)).toEqual([142.0, 140.1]);
    expect(e.reports[1].magnitude).toEqual({ value: 35, unit: "kts" });
    expect(e.sources).toEqual([{ name: "Joint Typhoon Warning Center", url: "https://www.metoc.navy.mil/jtwc/products/wp3126.tcw" }]);
  });

  it("maps fires, sea and lake ice, and volcanoes, and skips categories it does not draw", () => {
    const one = (id: string, cat: string) => ({ ...storm, id, categories: [{ id: cat }], geometry: [storm.geometry[0]] });
    const kinds = parseEonet({ events: [one("A", "wildfires"), one("B", "seaLakeIce"), one("C", "volcanoes"), one("D", "dustHaze")] })
      .map((e) => e.kind);
    expect(kinds).toEqual(["fire", "ice", "volcano"]);
  });

  it("skips a malformed event instead of failing the feed: bad id, no usable point, coordinates off the Earth", () => {
    const events = [
      { ...storm, id: "../x" },
      { ...storm, id: "P", geometry: [{ date: "2026-11-08T00:00:00Z", type: "Polygon", coordinates: [[[1, 2]]] }] },
      { ...storm, id: "Q", geometry: [{ date: "2026-11-08T00:00:00Z", type: "Point", coordinates: [200, 12] }] },
      { ...storm, id: "R", geometry: [{ date: "not a date", type: "Point", coordinates: [10, 12] }] },
      { ...storm, id: "OK" },
    ];
    expect(parseEonet({ events }).map((e) => e.id)).toEqual(["eonet-OK"]);
  });

  it("looks feed values up only among its own tables: a category or source of __proto__ is not one", () => {
    const proto = { ...storm, categories: [{ id: "constructor" }] };
    expect(parseEonet({ events: [proto] })).toEqual([]);
    const [e] = parseEonet({ events: [{ ...storm, sources: [{ id: "__proto__", url: "https://example.org/a" }] }] });
    expect(e.sources).toEqual([{ name: "__proto__", url: "https://example.org/a" }]);
  });

  it("drops a source link with a user name in it, and a report dated outside 1900–2100", () => {
    const [e] = parseEonet({ events: [{ ...storm, sources: [{ id: "JTWC", url: "https://nasa.gov@elsewhere.example/" }],
      geometry: [...storm.geometry, { date: 1e20, type: "Point", coordinates: [1, 1] }] }] });
    expect(e.sources).toEqual([]);
    expect(e.reports).toHaveLength(2);
  });

  it("cleans a title of control characters and keeps it short", () => {
    const [e] = parseEonet({ events: [{ ...storm, title: `Fire${String.fromCharCode(0x202e)} ${"x".repeat(200)}` }] });
    expect(e.title.startsWith("Fire x")).toBe(true);
    expect(Array.from(e.title).length).toBeLessThanOrEqual(80);
  });

  it("refuses a body that is not an EONET event list", () => {
    expect(() => parseEonet({ title: "nope" })).toThrow(/EONET/);
    expect(() => parseEonet(null)).toThrow(/EONET/);
  });
});

const quake = {
  type: "Feature",
  id: "us7000ty43",
  properties: { mag: 4.8, place: "153 km NW of Kavieng, Papua New Guinea", time: Date.UTC(2026, 10, 13, 1, 49), tsunami: 0, magType: "mww",
    type: "earthquake", title: "M 4.8 - 153 km NW of Kavieng, Papua New Guinea", url: "https://earthquake.usgs.gov/earthquakes/eventpage/us7000ty43" },
  geometry: { type: "Point", coordinates: [149.9613, -1.4671, 10] },
};

describe("reading the USGS earthquake feed", () => {
  it("makes one-report events with depth, magnitude and the USGS event page", () => {
    const { events, generated } = parseUsgs({ type: "FeatureCollection", metadata: { generated: 1794606564000 }, features: [quake] });
    expect(generated).toBe(1794606564000);
    expect(events).toEqual([{
      id: "usgs-us7000ty43", feed: "USGS", kind: "quake", title: "M 4.8, 153 km NW of Kavieng, Papua New Guinea",
      reports: [{ at: Date.UTC(2026, 10, 13, 1, 49), lat: -1.4671, lon: 149.9613, magnitude: { value: 4.8, unit: "mww" } }],
      sources: [{ name: "USGS Earthquake Hazards Program", url: "https://earthquake.usgs.gov/earthquakes/eventpage/us7000ty43" }],
      depthKm: 10, tsunami: false,
    }]);
  });

  it("keeps earthquakes only, and skips one with no magnitude", () => {
    const blast = { ...quake, id: "b1", properties: { ...quake.properties, type: "quarry blast" } };
    const noMag = { ...quake, id: "n1", properties: { ...quake.properties, mag: null } };
    expect(parseUsgs({ features: [blast, noMag, quake] }).events.map((e) => e.id)).toEqual(["usgs-us7000ty43"]);
  });

  it("refuses a body with no feature list", () => {
    expect(() => parseUsgs({ type: "FeatureCollection" })).toThrow(/USGS/);
  });
});
