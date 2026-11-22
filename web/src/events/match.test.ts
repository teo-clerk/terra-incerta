import { describe, expect, it } from "vitest";
import { matchFire, matchPerimeter, matchStorm, stormKey } from "./match";
import type { EarthEvent, EventKind } from "./types";

const event = (id: string, kind: EventKind, title: string, lat: number, lon: number): EarthEvent => ({
  id, feed: "EONET", kind, title, sources: [], depthKm: null, tsunami: false,
  reports: [{ at: Date.UTC(2026, 10, 20), lat: lat - 1, lon: lon - 1, magnitude: null }, { at: Date.UTC(2026, 10, 21), lat, lon, magnitude: null }],
});

const xavier = event("eonet-EONET_1", "storm", "Tropical Cyclone Xavier", -14.5, -170.2);
const fire = event("eonet-EONET_2", "fire", "Wildfire 201W, Perry, Mississippi", 31.2, -88.9);
const events = [xavier, fire, event("eonet-EONET_3", "storm", "Typhoon Cempaka", 12.5, 140.1)];

describe("a cyclone's name, without its class or its year", () => {
  it.each([
    ["XAVIER-26", "xavier"],
    ["Tropical Cyclone XAVIER-26", "xavier"],
    ["Hurricane Melissa", "melissa"],
    ["Super Typhoon Choi-wan", "choi-wan"],
    ["Post-Tropical Cyclone Rachel", "rachel"],
    ["Potential Tropical Cyclone Nine", "nine"],
  ])("%s is %s", (name, key) => expect(stormKey(name)).toBe(key));

  it("a number for a name cannot be matched by name", () => {
    expect(stormKey("02-20262027-27")).toBeNull();
    expect(stormKey("Tropical Depression 02")).toBeNull();
  });
});

describe("matching a cyclone to an EONET storm", () => {
  it("matches by name and by place", () => {
    expect(matchStorm({ name: "XAVIER-26", lat: -15, lon: -171 }, events)).toBe("eonet-EONET_1");
  });

  it("does not match the same name far away (another season's storm)", () => {
    expect(matchStorm({ name: "XAVIER-26", lat: 20, lon: 140 }, events)).toBeNull();
  });

  it("does not match a name inside another word", () => {
    expect(matchStorm({ name: "AVIER", lat: -15, lon: -171 }, events)).toBeNull();
  });

  it("does not match a fire, whatever its name", () => {
    expect(matchStorm({ name: "Perry", lat: 31.2, lon: -88.9 }, events)).toBeNull();
  });
});

describe("matching a perimeter to an EONET wildfire", () => {
  const square = (lat: number, lon: number, d: number) => [[[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]]];

  it("matches when the wildfire's latest report is inside the perimeter", () => {
    expect(matchPerimeter(square(31.2, -88.9, 0.05), events)).toBe("eonet-EONET_2");
  });

  it("matches when the report is within 10 km of its edge", () => {
    // 0.05° of latitude is about 5.6 km beyond the square's northern edge.
    expect(matchPerimeter(square(31.1, -88.9, 0.05), events)).toBe("eonet-EONET_2");
  });

  it("matches across the date line: a ring from 179.9° E to 179.9° W around a report at 179.95° E", () => {
    const aleutian = event("eonet-EONET_9", "fire", "Wildfire on Amchitka", 51.5, 179.95);
    const ring = [[[179.9, 51.45], [-179.9, 51.45], [-179.9, 51.55], [179.9, 51.55], [179.9, 51.45]]];
    expect(matchPerimeter(ring, [aleutian])).toBe("eonet-EONET_9");
    // Just outside, on the far side of 180°: within 10 km of the edge, not 40,000.
    expect(matchPerimeter([[[-179.95, 51.45], [-179.85, 51.45], [-179.85, 51.55], [-179.95, 51.55], [-179.95, 51.45]]], [aleutian])).toBe("eonet-EONET_9");
  });

  it("does not match a perimeter far from every wildfire", () => {
    expect(matchPerimeter(square(31.2, -87.5, 0.05), events)).toBeNull();
  });

  it("looks at every ring of a perimeter of several parts", () => {
    expect(matchPerimeter([...square(40, -100, 0.1), ...square(31.2, -88.9, 0.02)], events)).toBe("eonet-EONET_2");
  });
});

describe("matching a fire's detections to an EONET wildfire", () => {
  it("matches within 10 km of the wildfire's latest report", () => {
    expect(matchFire({ lat: 31.25, lon: -88.9 }, events)).toBe("eonet-EONET_2");
  });

  it("does not match farther, nor a storm", () => {
    expect(matchFire({ lat: 31.4, lon: -88.9 }, events)).toBeNull();
    expect(matchFire({ lat: -14.5, lon: -170.2 }, events)).toBeNull();
  });
});
