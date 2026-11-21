import { describe, expect, it } from "vitest";
import { elevationText } from "./elevation";

describe("saying how high a point is", () => {
  it("rounds to the metre and says which side of sea level", () => {
    expect(elevationText(812.4)).toBe("812 m above sea level");
    expect(elevationText(-3410.6)).toBe("3,411 m below sea level");
    expect(elevationText(0.4)).toBe("At sea level");
  });
});
