import { describe, expect, it } from "vitest";
import { elementsWhen, orbitFacts } from "./facts";

describe("an orbit's facts from its mean motion and eccentricity", () => {
  it("gives the Space Station's period and height", () => {
    const iss = orbitFacts(15.5, 0.0005, 51.6);
    expect(iss.periodMin).toBeCloseTo(92.9, 1);
    expect(iss.perigeeKm).toBeGreaterThan(410);
    expect(iss.apogeeKm).toBeLessThan(430);
    expect(iss.kind).toBe("Low Earth orbit");
  });

  it("names the belt, the middle orbits and the elliptical ones", () => {
    expect(orbitFacts(1.0027, 0.0002, 0.05).kind).toBe("Geostationary orbit");
    expect(orbitFacts(1.0027, 0.0002, 0.05).perigeeKm).toBeCloseTo(35_786, -2);
    expect(orbitFacts(1.0027, 0.0002, 8).kind).toBe("Geosynchronous orbit");
    expect(orbitFacts(1.7, 0.0005, 56).kind).toBe("Medium Earth orbit");
    expect(orbitFacts(2.006, 0.7, 63.4).kind).toBe("Highly elliptical orbit");
  });
});

describe("when an object's elements are from, against the clock", () => {
  it("says the epoch and how far before or after the clock's time it is", () => {
    const clock = new Date("2026-11-22T14:00:00Z");
    expect(elementsWhen(Date.parse("2026-11-22T02:00:00Z"), clock)).toBe("Elements of 22 Nov 2026, 02:00 UTC, 12.0 h before the clock's time");
    expect(elementsWhen(Date.parse("2026-11-25T14:00:00Z"), clock)).toBe("Elements of 25 Nov 2026, 14:00 UTC, 3.0 days after the clock's time");
  });
});
