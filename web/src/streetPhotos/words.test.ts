import { describe, expect, it } from "vitest";
import { authorsWords, distanceWords, foundWords, headingWords, photoAlt, photoWords, PRESS_WORDS, takenDay, thumbCaption } from "./words";
import type { Found, StreetPhoto } from "./search";

const photo = (o: Partial<StreetPhoto> = {}): StreetPhoto => ({
  id: "9a479835-1331-4b8a-adce-f2173f61ffc8", distanceM: 12.4, takenMs: Date.parse("2025-05-08T09:22:36Z"), headingDeg: 40, is360: false,
  licence: { id: "etalab-2.0", name: "Licence Ouverte 2.0 (Etalab)", url: null }, authors: ["A survey company"], moreAuthors: 0,
  instanceHost: "panoramax.ign.fr", pictures: null, page: null, ...o,
});
const found = (shown: number, listed: number): Found => ({ shown: Array.from({ length: shown }, () => photo()), listed: Array.from({ length: listed }, () => photo()), total: shown + listed });

describe("street photos in words", () => {
  it("say what the press sends, and to whom, before it is pressed", () => {
    expect(PRESS_WORDS).toBe("Finding street photos sends this point to Panoramax's catalogue (api.panoramax.xyz), which sees it, with 40 m around it, and your IP address. For each photo shown, IGN's picture storage sees your IP address and which photo.");
  });

  it("say what was found: none, shown, listed, or both", () => {
    expect(foundWords(found(0, 0))).toBe("No street photos found within 40 m of this point.");
    expect(foundWords(found(1, 0))).toBe("1 street photo within 40 m.");
    expect(foundWords(found(2, 0))).toBe("2 street photos within 40 m, one from each pass.");
    expect(foundWords(found(0, 1))).toBe("1 street photo within 40 m, given as a link only.");
    expect(foundWords(found(2, 3))).toBe("5 street photos within 40 m, one from each pass: 2 shown here, 3 given as links only.");
  });

  it("say when, how far and which way, a 360° photo as shown flat", () => {
    expect(photoWords(photo())).toBe("Taken on 8 May 2025 at 09:22 UTC, 12 m from the point, looking north-east.");
    expect(photoWords(photo({ is360: true }))).toBe("Taken on 8 May 2025 at 09:22 UTC, 12 m from the point. A 360° photo, shown flat.");
    expect(photoWords(photo({ takenMs: null, headingDeg: null, distanceM: 0.4 }))).toBe("Time not given, under 1 m from the point.");
    expect(takenDay(null)).toBe("Date not given");
    expect(distanceWords(39.6)).toBe("40 m");
  });

  it("name eight compass points", () => {
    expect([0, 22, 23, 90, 180, 225, 315, 338, 359.9].map(headingWords)).toEqual(
      ["north", "north", "north-east", "east", "south", "south-west", "north-west", "north", "north"]);
  });

  it("name the authors as the licence asks, and say when there are more", () => {
    expect(authorsWords(["A"], 0)).toBe("By A");
    expect(authorsWords(["A", "B"], 0)).toBe("By A and B");
    expect(authorsWords(["A", "B", "C"], 0)).toBe("By A, B and C");
    expect(authorsWords(["A", "B", "C"], 2)).toBe("By A, B, C and 2 others");
    expect(authorsWords([], 0)).toBe("Author not given");
  });

  it("describe each thumbnail for a screen reader", () => {
    expect(photoAlt(photo(), 0, 2)).toBe("8 May 2025, 12 m away. Street photo 1 of 2.");
    expect(thumbCaption(photo({ takenMs: null, distanceM: 0.2 }))).toBe("Date not given, under 1 m away");
  });
});
