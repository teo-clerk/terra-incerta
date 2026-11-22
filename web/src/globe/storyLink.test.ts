import { describe, expect, it } from "vitest";
import type { EarthEvent } from "../events/types";
import type { SatelliteRecord } from "../lib/types";
import type { Tracked } from "../satellites/orbit";
import type { StorySubject } from "../stories/handle";
import { goneText, parseStoryLink, storyLinkOf } from "./storyLink";

const fire = { id: "eonet-EONET_9100", kind: "fire", title: "Wildfire Old Burn" } as EarthEvent;
const storm = { id: "eonet-EONET_9200", kind: "storm", title: "Tropical Cyclone Xavier" } as EarthEvent;
const s2c = { record: { norad: 60989, name: "Sentinel-2C" } as SatelliteRecord } as Tracked;

describe("a story in the address", () => {
  it("writes each kind of story so that reading it back gives the same story", () => {
    const subjects: StorySubject[] = [
      { kind: "wildfire", event: fire },
      { kind: "storm", event: storm },
      { kind: "satellite", satellite: s2c, place: { lat: 0, lon: 0, name: "x" }, row: null, startMs: 0 },
    ];
    expect(subjects.map(storyLinkOf)).toEqual(["#/?story=wildfire:eonet-EONET_9100", "#/?story=storm:eonet-EONET_9200", "#/?story=satellite:60989"]);
    expect(subjects.map((s) => parseStoryLink(storyLinkOf(s)))).toEqual([
      { kind: "wildfire", eventId: "eonet-EONET_9100" }, { kind: "storm", eventId: "eonet-EONET_9200" }, { kind: "satellite", norad: 60989 },
    ]);
  });

  it("ignores anything malformed, never guessing", () => {
    for (const hash of ["#/?story=", "#/?story=wildfire", "#/?story=quake:usgs-us7000ty43", "#/?story=wildfire:../x", "#/?story=satellite:abc",
      "#/?story=satellite:12345678", "#/lab?story=satellite:60989", "#/?sat=60989", ""]) {
      expect(parseStoryLink(hash)).toBeNull();
    }
    expect(parseStoryLink("#/?story=wildfire%3Aeonet-EONET_9100")).toEqual({ kind: "wildfire", eventId: "eonet-EONET_9100" });
  });

  it("says why a linked story cannot be told", () => {
    expect(goneText({ kind: "wildfire", eventId: "eonet-EONET_9100" }))
      .toBe("This link's story can't be told: NASA's event tracker no longer lists the wildfire it was about (EONET_9100).");
    expect(goneText({ kind: "storm", eventId: "eonet-EONET_9200" }))
      .toBe("This link's story can't be told: NASA's event tracker no longer lists the storm it was about (EONET_9200).");
    expect(goneText({ kind: "wildfire", eventId: "eonet-EONET_9003" }, { listed: true }))
      .toBe("This link's story can't be told: the event it was about (EONET_9003) is not a wildfire or a storm.");
    expect(goneText({ kind: "satellite", norad: 12345 })).toBe("This link's story can't be told: this page does not know the satellite it was about (NORAD 12345).");
    expect(goneText({ kind: "satellite", norad: 39634 }, { name: "Sentinel-1A" }))
      .toBe("This link's story can't be told: Sentinel-1A is not imaging, or its orbit data is too old to draw it at the clock's time.");
    expect(goneText({ kind: "satellite", norad: 60989 }, { satellitesFailed: true })).toBe("This link's story can't be told: the satellites' orbit data did not load.");
  });
});
