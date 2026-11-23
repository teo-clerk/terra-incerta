import { describe, expect, it } from "vitest";
import { cameraTitle, nearbyWords, takenWords, viewLabel } from "./words";

const inkoo = { id: "C01503", name: "Inkoo", road: 51, lat: 60.05, lon: 24.0, views: ["C0150301", "C0150302", "C0150309"] };
const now = new Date("2026-11-23T03:10:00Z");

describe("a road camera's words", () => {
  it("names the road and the place, or the place alone", () => {
    expect(cameraTitle(inkoo)).toBe("Road 51, Inkoo");
    expect(cameraTitle({ ...inkoo, road: null, name: "Åland Eckerö" })).toBe("Åland Eckerö");
  });

  it("numbers the views, since the list does not name them", () => {
    expect(viewLabel(0, 3)).toBe("View 1 of 3");
    expect(viewLabel(0, 1)).toBe("The camera's view");
  });

  it("says when a picture was taken as the server says, and an old one first", () => {
    expect(takenWords(Date.parse("2026-11-23T03:04:58Z"), now)).toBe("Taken at 03:04 UTC, 5 minutes ago, as Digitraffic's server says.");
    expect(takenWords(Date.parse("2026-11-23T01:00:00Z"), now)).toMatch(/^An old picture: taken at 01:00 UTC, 2 hours ago/);
    expect(takenWords(null, now)).toBe("Digitraffic's server did not say when this picture was taken.");
  });

  it("names the nearest camera by its distance from the clicked place", () => {
    expect(nearbyWords({ camera: inkoo, km: 2.9 })).toBe("Road camera 3 km away: Road 51, Inkoo.");
    expect(nearbyWords({ camera: inkoo, km: 0.4 })).toBe("Road camera under 1 km away: Road 51, Inkoo.");
  });
});
