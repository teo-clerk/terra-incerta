import { describe, expect, it } from "vitest";
import { cleanName, deepLink, parseDeepLink, pushSelection, sameSelection, type Selection } from "./selection";

describe("deep links: a card can be shared as a URL", () => {
  it("round-trips a satellite and a point", () => {
    const sat: Selection = { kind: "satellite", norad: 60989 };
    const point: Selection = { kind: "point", place: { lat: 40.8267, lon: 14.1394, name: "Near Pozzuoli" } };
    expect(parseDeepLink(deepLink(sat))).toEqual(sat);
    expect(parseDeepLink(deepLink(point))).toEqual({ kind: "point", place: { lat: 40.8267, lon: 14.1394, name: "Near Pozzuoli" } });
    expect(deepLink(null)).toBe("#/");
  });
  it("round-trips a live event by its feed and id, and refuses an id that is not one", () => {
    const sel = { kind: "event" as const, id: "usgs-us7000ty43" };
    expect(deepLink(sel)).toBe("#/?event=usgs-us7000ty43");
    expect(parseDeepLink("#/?event=usgs-us7000ty43")).toEqual(sel);
    expect(parseDeepLink("#/?event=../x")).toBeNull();
    expect(parseDeepLink("#/?event=nasa-1")).toBeNull();
    expect(sameSelection(sel, { kind: "event", id: "usgs-us7000ty43" })).toBe(true);
    expect(sameSelection(sel, { kind: "event", id: "usgs-other" })).toBe(false);
  });
  it("tells a place worth a look from a plain point on the same spot", () => {
    const plain: Selection = { kind: "point", place: { lat: 37.751, lon: 14.994, name: "Etna" } };
    const sight: Selection = { kind: "point", place: { lat: 37.751, lon: 14.994, name: "Etna", sight: "etna" } };
    expect(sameSelection(plain, sight)).toBe(false);
    expect(sameSelection(sight, sight)).toBe(true);
    expect(pushSelection([plain], sight)).toEqual([plain, sight]);
  });
  it("round-trips a place worth a look by its id, and refuses one it does not know", () => {
    const linked = parseDeepLink("#/?sight=etna");
    expect(linked).toEqual({ kind: "point", place: { lat: 37.751, lon: 14.994, name: "Etna", sight: "etna" } });
    expect(deepLink(linked)).toBe("#/?sight=etna");
    expect(parseDeepLink("#/?sight=atlantis")).toBeNull();
    expect(parseDeepLink("#/?sight=__proto__")).toBeNull();
  });
  it("refuses anything malformed rather than guessing", () => {
    expect(parseDeepLink("#/?sat=abc")).toBeNull();
    expect(parseDeepLink("#/?sat=12345678")).toBeNull();
    expect(parseDeepLink("#/?lat=95&lon=10")).toBeNull();
    expect(parseDeepLink("#/?lat=45&lon=")).toBeNull();
    expect(parseDeepLink("#/lab?sat=60989")).toBeNull();
    expect(parseDeepLink("#/")).toBeNull();
  });
  it("names an unnamed point by its coordinates and cuts an over-long name", () => {
    const parsed = parseDeepLink("#/?lat=10&lon=-20");
    expect(parsed).toEqual({ kind: "point", place: { lat: 10, lon: -20, name: "10.00° N 20.00° W" } });
    const long = parseDeepLink(`#/?lat=10&lon=20&name=${"x".repeat(200)}`);
    expect(long?.kind === "point" && long.place.name.length).toBe(80);
  });
});

describe("a catalogue object's link names its file", () => {
  it("round-trips an object of the catalogue; Starlink's, not drawn, opens nothing", () => {
    const sel = { kind: "object", feed: "catalogue", norad: 25544 } as const;
    expect(parseDeepLink(deepLink(sel))).toEqual(sel);
    expect(deepLink(sel)).toBe("#/?object=25544");
    expect(parseDeepLink("#/?starlink=44713")).toBeNull();
  });

  it("refuses a malformed number, and tells an object from a curated satellite and from the other file", () => {
    expect(parseDeepLink("#/?object=x")).toBeNull();
    expect(parseDeepLink("#/?object=123456789")).toBeNull();
    expect(sameSelection({ kind: "object", feed: "catalogue", norad: 1 }, { kind: "object", feed: "starlink", norad: 1 })).toBe(false);
    expect(sameSelection({ kind: "satellite", norad: 1 }, { kind: "object", feed: "catalogue", norad: 1 })).toBe(false);
    expect(sameSelection({ kind: "object", feed: "starlink", norad: 1 }, { kind: "object", feed: "starlink", norad: 1 })).toBe(true);
  });
});

describe("the Back button's history", () => {
  const a: Selection = { kind: "satellite", norad: 1 };
  const b: Selection = { kind: "satellite", norad: 2 };
  it("adds a new card, ignores reopening the same one, and keeps at most 20", () => {
    expect(pushSelection([a], b)).toEqual([a, b]);
    expect(pushSelection([a, b], { kind: "satellite", norad: 2 })).toEqual([a, b]);
    const long = Array.from({ length: 20 }, (_, i): Selection => ({ kind: "satellite", norad: i }));
    expect(pushSelection(long, { kind: "satellite", norad: 99 })).toHaveLength(20);
  });
  it("treats two clicks within a metre or so as the same point", () => {
    const p = (lat: number): Selection => ({ kind: "point", place: { lat, lon: 0, name: "x" } });
    expect(sameSelection(p(1), p(1.000001))).toBe(true);
    expect(sameSelection(p(1), p(1.01))).toBe(false);
  });
});

describe("what a link may carry", () => {
  it("never writes the visitor's own location into the address", () => {
    expect(deepLink({ kind: "point", place: { lat: 45.4642, lon: 9.19, name: "You are here", mine: true } })).toBe("#/");
  });
  it("strips control and direction-override characters from a linked name and cuts it whole", () => {
    expect(cleanName("Rome\u202Eemor\n\tcity")).toBe("Rome emor city");
    expect(Array.from(cleanName("🛰".repeat(100)))).toHaveLength(80);
    const sel = parseDeepLink("#/?lat=1&lon=2&name=%E2%80%AE%E2%80%AE");
    expect(sel?.kind === "point" && sel.place.name).toBe("1.00° N 2.00° E");
  });
});

describe("a phase 4 family's record has a link of its own", () => {
  it("round-trips a launch by its id", () => {
    const sel = { kind: "family", family: "launch", id: "951a341f-236b-42fe-a667-4ab2fcf36eac" } as const;
    expect(deepLink(sel)).toBe("#/?launch=951a341f-236b-42fe-a667-4ab2fcf36eac");
    expect(parseDeepLink(deepLink(sel))).toEqual(sel);
  });

  it("refuses an id that is not one, rather than guessing", () => {
    expect(parseDeepLink("#/?launch=")).toBeNull();
    expect(parseDeepLink("#/?launch=<script>")).toBeNull();
    expect(parseDeepLink(`#/?launch=${"a".repeat(65)}`)).toBeNull();
  });

  it("round-trips a fire perimeter by its incident id", () => {
    const sel = { kind: "family", family: "perimeter", id: "2026-NMGNF-000123" } as const;
    expect(deepLink(sel)).toBe("#/?perimeter=2026-NMGNF-000123");
    expect(parseDeepLink(deepLink(sel))).toEqual(sel);
  });

  it("round-trips a flood extent by its activation and area", () => {
    const sel = { kind: "family", family: "flood", id: "EMSR936-1" } as const;
    expect(deepLink(sel)).toBe("#/?flood=EMSR936-1");
    expect(parseDeepLink(deepLink(sel))).toEqual(sel);
    expect(parseDeepLink("#/?flood=../x")).toBeNull();
  });

  it("tells two families' records apart even with the same id", () => {
    const a = { kind: "family", family: "launch", id: "x1" } as const;
    expect(sameSelection(a, { ...a })).toBe(true);
    expect(sameSelection(a, { ...a, id: "x2" })).toBe(false);
    expect(sameSelection(a, { ...a, family: "perimeter" })).toBe(false);
  });
});

describe("a ship has a link of its own (phase 7)", () => {
  it("round-trips a ship by its MMSI", () => {
    const sel = { kind: "ship", mmsi: 230999001 } as const;
    expect(deepLink(sel)).toBe("#/?ship=230999001");
    expect(parseDeepLink(deepLink(sel))).toEqual(sel);
  });

  it("refuses anything but nine digits", () => {
    expect(parseDeepLink("#/?ship=")).toBeNull();
    expect(parseDeepLink("#/?ship=23099900")).toBeNull();
    expect(parseDeepLink("#/?ship=2309990011")).toBeNull();
    expect(parseDeepLink("#/?ship=23099900x")).toBeNull();
    // Coast stations and groups (00…, 0…) are not drawn (ships/ais.ts), and a number would lose their zeros.
    expect(parseDeepLink("#/?ship=002301234")).toBeNull();
    expect(parseDeepLink("#/?ship=023012345")).toBeNull();
  });

  it("tells two ships apart", () => {
    const a = { kind: "ship", mmsi: 230999001 } as const;
    expect(sameSelection(a, { ...a })).toBe(true);
    expect(sameSelection(a, { kind: "ship", mmsi: 230999002 })).toBe(false);
  });
});

describe("a cell of the interference map has a link of its own (phase 7)", () => {
  it("round-trips a cell by its id, without where it was clicked", () => {
    expect(deepLink({ kind: "cell", id: "e50:4,-13", at: { lat: 59.5, lon: 26 } })).toBe("#/?cell=e50%3A4%2C-13");
    expect(parseDeepLink("#/?cell=e50%3A4%2C-13")).toEqual({ kind: "cell", id: "e50:4,-13", at: null });
    expect(sameSelection({ kind: "cell", id: "e50:4,-13", at: null }, { kind: "cell", id: "e50:4,-13", at: { lat: 1, lon: 2 } })).toBe(true);
  });

  it("ignores a malformed cell", () => {
    for (const bad of ["", "e50", "e50:4", "x50:4,13", "e50:4,13,2", "e5000:1,1", "e50:1234567,1"]) {
      expect(parseDeepLink(`#/?cell=${encodeURIComponent(bad)}`)).toBeNull();
    }
  });
});

describe("an aircraft in the still picture has a link of its own (phase 7)", () => {
  it("round-trips an aircraft by its ICAO address", () => {
    expect(deepLink({ kind: "aircraft", id: "~a1b2c3" })).toBe("#/?aircraft=~a1b2c3");
    expect(parseDeepLink("#/?aircraft=4ca7b5")).toEqual({ kind: "aircraft", id: "4ca7b5" });
    expect(parseDeepLink("#/?aircraft=~a1b2c3")).toEqual({ kind: "aircraft", id: "~a1b2c3" });
  });

  it("ignores a malformed address", () => {
    for (const bad of ["", "4CA7B5", "4ca7b", "4ca7b55", "~~a1b2c3", "g00000"]) expect(parseDeepLink(`#/?aircraft=${bad}`)).toBeNull();
  });
});

describe("a road camera has a link of its own (phase 8)", () => {
  it("round-trips a camera by its station id", () => {
    expect(deepLink({ kind: "camera", id: "C01503" })).toBe("#/?camera=C01503");
    expect(parseDeepLink("#/?camera=C01503")).toEqual({ kind: "camera", id: "C01503" });
    expect(sameSelection({ kind: "camera", id: "C01503" }, { kind: "camera", id: "C01503" })).toBe(true);
    expect(sameSelection({ kind: "camera", id: "C01503" }, { kind: "camera", id: "C01504" })).toBe(false);
  });

  it("ignores a malformed id, never a picture's address", () => {
    for (const bad of ["", "c01503", "C1503", "C015030", "C0150301", "C01503.jpg", "../C01503"]) expect(parseDeepLink(`#/?camera=${encodeURIComponent(bad)}`)).toBeNull();
  });
});
