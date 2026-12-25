import { describe, expect, it } from "vitest";
import { namesSomething, parseTutorialLink, STEPS } from "./tutorial";

describe("the guided tour's address", () => {
  it("starts the tour from the globe's address, and only when it says so", () => {
    expect(parseTutorialLink("#/?tutorial=1")).toBe(true);
    for (const hash of ["", "#/", "#/?tutorial=0", "#/?tutorial", "#/about?tutorial=1", "#/lab?tutorial=1"]) expect(parseTutorialLink(hash), hash).toBe(false);
  });

  it("gives way to a card's or a story's link", () => {
    for (const hash of ["#/?sat=60989&tutorial=1", "#/?tutorial=1&story=satellite:60989", "#/?tutorial=1&lat=41.4&lon=2.2"]) {
      expect(namesSomething(hash), hash).toBe(true);
      expect(parseTutorialLink(hash), hash).toBe(false);
    }
    expect(namesSomething("#/?tutorial=1")).toBe(false);
  });

  it("walks the globe, the layers, their evidence, the search and the satellites, in that order", () => {
    expect(STEPS).toEqual(["globe", "layers", "evidence", "search", "satellites"]);
  });
});
