import { describe, expect, it } from "vitest";
import { LOOKS, lookById, lookForKey } from "./looks";

describe("the sensor looks", () => {
  it("are four, each on its own number key, and 0 is the plain picture", () => {
    expect(LOOKS.map((l) => [l.key, l.id])).toEqual([["1", "thermal"], ["2", "nightVision"], ["3", "crt"], ["4", "noir"]]);
    expect(lookForKey("0")).toBeNull();
    expect(lookForKey("2")).toBe("nightVision");
    expect(lookForKey("9")).toBeUndefined();
    expect(lookForKey("a")).toBeUndefined();
  });

  it("each say they are a styled picture, and none claims to measure anything", () => {
    for (const look of LOOKS) {
      expect(look.caption).toMatch(/^Styled picture: /);
      expect(look.caption).not.toMatch(/°|kelvin|measured/i);
    }
    expect(lookById("thermal")?.caption).toMatch(/brightness, not temperature/);
    expect(lookById("nope")).toBeUndefined();
  });
});
