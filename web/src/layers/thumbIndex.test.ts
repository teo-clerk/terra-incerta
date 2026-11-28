import { describe, expect, it } from "vitest";
import index from "./thumbs.json";
import { madeOn, thumbOf } from "./thumbs";

describe("thumbOf", () => {
  it("gives a row's picture as an address on this site", () => {
    expect(thumbOf("aircraft")).toBe("data/thumbs/aircraft.jpg");
    expect(thumbOf("osm_reference")).toBe("data/thumbs/osm_reference.svg");
  });

  it("gives nothing for a row with no picture", () => {
    expect(thumbOf("no_such_layer")).toBeNull();
  });

  it("gives nothing for a name every object carries", () => {
    expect(thumbOf("constructor")).toBeNull();
    expect(thumbOf("__proto__")).toBeNull();
  });
});

describe("madeOn", () => {
  it("is the day the pictures were made, at midnight UTC", () => {
    expect(madeOn.toISOString().slice(0, 10)).toBe(index.made);
    expect(madeOn.getUTCHours()).toBe(0);
  });
});
