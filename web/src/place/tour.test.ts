import { describe, expect, it } from "vitest";
import { SIGHTS } from "./sights";
import { firstStop, stopOf, TOUR } from "./tour";

describe("the tour of places worth a look", () => {
  it("visits every place once", () => {
    expect([...TOUR].sort()).toEqual(SIGHTS.map((s) => s.id).sort());
  });
  it("leads from each stop to the next, and from the last back to the first", () => {
    expect(stopOf(firstStop().id)).toMatchObject({ number: 1, of: TOUR.length, next: { id: TOUR[1] } });
    expect(stopOf(TOUR[TOUR.length - 1])?.next.id).toBe(TOUR[0]);
    expect(stopOf("nowhere")).toBeNull();
  });
});
