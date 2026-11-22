import { describe, expect, it } from "vitest";
import { compassPoint } from "./compass";

describe("a direction in words", () => {
  it("names the nearest of sixteen points, wrapping at north", () => {
    expect(compassPoint(0)).toBe("N");
    expect(compassPoint(359)).toBe("N");
    expect(compassPoint(11.2)).toBe("N");
    expect(compassPoint(11.3)).toBe("NNE");
    expect(compassPoint(90)).toBe("E");
    expect(compassPoint(247.5)).toBe("WSW");
    expect(compassPoint(-90)).toBe("W");
  });
});
