import { describe, expect, it } from "vitest";
import { confidenceWords, elapsedWords, sourceLine } from "./words";

const ROWS = [{ id: "viirs_true_colour", title: "The day's Earth in true colour (NASA VIIRS)" }];

describe("a chapter's words", () => {
  it("names each source: a registry row by its title, a feed and the tracker by who made them", () => {
    expect(sourceLine(["eonet", "viirs_true_colour"], ROWS)).toBe("From NASA's event tracker (EONET) and The day's Earth in true colour (NASA VIIRS).");
    expect(sourceLine(["fires", "eonet"], ROWS)).toBe("From NASA FIRMS fire detections and NASA's event tracker (EONET).");
    expect(sourceLine(["cyclones-gdacs", "wind", "sentinel2"], ROWS)).toBe("From GDACS cyclone tracks, NOAA's GFS wind forecast and Copernicus Sentinel-2 pictures.");
    expect(sourceLine([], ROWS)).toBe("");
  });

  it("says how sure a chapter is, in a word and a sentence", () => {
    expect(confidenceWords("reported")).toEqual({ word: "Reported", rest: "as an agency reported it, not measured here." });
    expect(confidenceWords("measured")).toEqual({ word: "Measured", rest: "by a satellite's instrument." });
    expect(confidenceWords("estimated").word).toBe("Estimated");
    expect(confidenceWords("forecast").rest).toContain("may be off");
  });

  it("gives elapsed and total time as minutes and seconds", () => {
    expect(elapsedWords(0, 35)).toEqual({ shown: "0:00 / 0:35", spoken: "0 seconds of 35 seconds" });
    expect(elapsedWords(72.9, 125)).toEqual({ shown: "1:12 / 2:05", spoken: "1 minute 12 seconds of 2 minutes 5 seconds" });
    expect(elapsedWords(Number.NaN, 10).shown).toBe("0:00 / 0:10");
  });
});
