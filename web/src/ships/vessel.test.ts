import { describe, expect, it } from "vitest";
import { etaWords, navStatusWords, parseVessel, shipTypeWords } from "./vessel";

const raw = {
  callSign: "9LS2060", destination: "GOF FOR ORDER", draught: 65, eta: 750336, imo: 9260275, mmsi: 667002357,
  name: "KATRAN", posType: 1, referencePointA: 142, referencePointB: 34, referencePointC: 16, referencePointD: 16, shipType: 80,
  timestamp: 1795389166978,
};

describe("parseVessel", () => {
  it("reads what a ship's crew broadcast about it", () => {
    expect(parseVessel(raw, 667002357)).toEqual({
      mmsi: 667002357, name: "KATRAN", callSign: "9LS2060", imo: 9260275, shipType: 80, destination: "GOF FOR ORDER",
      draughtM: 6.5, lengthM: 176, beamM: 32, eta: { month: 11, day: 14, hour: 12, minute: 0 },
    });
  });

  it("leaves out what is not given or cannot be right, and cleans the crew's typing", () => {
    const v = parseVessel({ ...raw, name: "  NO\u0007NAME  ", destination: "", draught: 0, imo: 0, callSign: null, eta: 1596, referencePointA: 0, referencePointB: 0 }, 667002357)!;
    expect(v.name).toBe("NO NAME");
    expect(v.destination).toBeNull();
    expect(v.draughtM).toBeNull();
    expect(v.imo).toBeNull();
    expect(v.callSign).toBeNull();
    expect(v.eta).toBeNull();
    expect(v.lengthM).toBeNull();
  });

  it("refuses an answer about another ship, or not about a ship at all", () => {
    expect(parseVessel(raw, 230999001)).toBeNull();
    expect(parseVessel(null, 667002357)).toBeNull();
    expect(parseVessel({ mmsi: "667002357" }, 667002357)).toBeNull();
  });
});

describe("the words for AIS's codes", () => {
  it("names a ship's type, or says it is not given", () => {
    expect(shipTypeWords(80)).toBe("Tanker");
    expect(shipTypeWords(71)).toBe("Cargo ship");
    expect(shipTypeWords(60)).toBe("Passenger ship");
    expect(shipTypeWords(52)).toBe("Tug");
    expect(shipTypeWords(37)).toBe("Pleasure craft");
    expect(shipTypeWords(0)).toBeNull();
    expect(shipTypeWords(null)).toBeNull();
  });

  it("names a navigational status", () => {
    expect(navStatusWords(0)).toBe("under way using its engine");
    expect(navStatusWords(5)).toBe("moored");
    expect(navStatusWords(1)).toBe("at anchor");
    expect(navStatusWords(null)).toBeNull();
    expect(navStatusWords(13)).toBeNull();
  });

  it("gives the arrival its crew set, which has no year", () => {
    expect(etaWords({ month: 11, day: 14, hour: 12, minute: 0 })).toBe("14 Nov, 12:00 UTC");
    expect(etaWords({ month: 2, day: 3, hour: 24, minute: 60 })).toBe("3 Feb");
  });
});
