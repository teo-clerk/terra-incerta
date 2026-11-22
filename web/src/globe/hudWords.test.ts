import { describe, expect, it } from "vitest";
import { heightWords, latLonWords, utcWords } from "./hudWords";

describe("the console's readouts", () => {
  it("say a place with hemispheres, two decimals, and no minus signs", () => {
    expect(latLonWords(41.8312, 12.6745)).toBe("41.83° N  12.67° E");
    expect(latLonWords(-33.9, -70.65)).toBe("33.90° S  70.65° W");
    expect(latLonWords(0, 0)).toBe("0.00° N  0.00° E");
  });

  it("say a height in metres near the ground, tenths of a kilometre lower down, whole kilometres up high", () => {
    expect(heightWords(0.8504)).toBe("850 m");
    expect(heightWords(12.34)).toBe("12.3 km");
    expect(heightWords(24_512.6)).toBe("24,513 km");
  });

  it("say the clock in UTC to the second", () => {
    expect(utcWords(new Date(Date.UTC(2026, 10, 22, 3, 55, 12, 900)))).toBe("2026-11-22 03:55:12 UTC");
  });
});
