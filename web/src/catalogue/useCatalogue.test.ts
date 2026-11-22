import { describe, expect, it } from "vitest";
import { feedsNeeded } from "./useCatalogue";

describe("which catalogue files are needed", () => {
  it("none at first, the catalogue for any class, and a linked object's own file even with its class off", () => {
    expect([...feedsNeeded(new Set(), null)]).toEqual([]);
    expect([...feedsNeeded(new Set(["weather"]), null)]).toEqual(["catalogue"]);
    expect([...feedsNeeded(new Set(), "catalogue")]).toEqual(["catalogue"]);
    expect([...feedsNeeded(new Set(["starlink"]), null)]).toEqual(["starlink"]);
  });

  it("the catalogue when something on the page asks for it (what is watching a place), with no class on", () => {
    expect([...feedsNeeded(new Set(), null, true)]).toEqual(["catalogue"]);
    expect([...feedsNeeded(new Set(), null, false)]).toEqual([]);
  });
});
