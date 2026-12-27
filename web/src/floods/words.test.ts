import { describe, expect, it } from "vitest";
import { decodeFloods, type Flood, type FloodArea } from "./flood";
import {
  activationUrl, ageWords, areaTitle, countryWords, CREDIT_WORDS, drawnShare, drawnWords, emsCredit, notDrawnWords, shortWords, floodStatus, floodSummary, hectareWords, imageDates,
  laterWords, productWords,
} from "./words";

const H = 3_600_000;
const D = 24 * H;
const flood = (over: Partial<FloodArea> = {}): Flood => decodeFloods([{
  id: "EMSR936-1", activation: "EMSR936", activation_name: "Flood in Ecuador", year: 2026, countries: ["Ecuador"], aoi: 1, aoi_name: "Milagro",
  product: "DEL_PRODUCT", monitoring: 0, imaged: "2026-11-18T23:33:00Z", imaged_from: null, sensors: ["TerraSAR-X"], resolutions: ["3.0 m"], later: null,
  mapped_ha: 2706.45, drawn_ha: 2680, patches: 181, within_m: 50, centre: [-79.68, -2.07], bbox: [-79.75, -2.17, -79.54, -2.05], polygons: [], ...over,
}])[0];
const NOW = Date.parse("2026-12-27T23:40:00Z");

describe("how long ago an area was imaged", () => {
  const at = Date.parse("2026-11-18T23:33:00Z");
  it("is in hours under 48, and in days from then on", () => {
    expect(ageWords(at, at + 30 * 60_000)).toBe("under an hour old");
    expect(ageWords(at, at + H)).toBe("1 hour old");
    expect(ageWords(at, at + 47 * H)).toBe("47 hours old");
    expect(ageWords(at, at + 48 * H)).toBe("2 days old");
    expect(ageWords(at, at + 39 * D)).toBe("39 days old");
    expect(ageWords(at, at - H)).toBe("under an hour old");
  });
});

describe("what a card and a row say of an area", () => {
  it("sums it up: the image, its age and the flooded hectares", () => {
    expect(floodSummary(flood(), NOW)).toBe("Mapped from an image of 18 Nov 2026, 23:33 UTC, 39 days old: 2,706 ha of flooded area.");
  });

  it("says the day once for images of one day, and each day once when they cross midnight UTC", () => {
    expect(floodSummary(flood({ imaged_from: "2026-11-18T05:12:00Z" }), NOW))
      .toBe("Mapped from images of 18 Nov 2026, 05:12 to 23:33 UTC, 39 days old: 2,706 ha of flooded area.");
    const crossed = flood({ imaged_from: "2026-11-17T23:50:00Z", imaged: "2026-11-18T00:10:00Z" });
    expect(floodSummary(crossed, NOW)).toContain("Mapped from images of 17 Nov 2026, 23:50 UTC to 18 Nov 2026, 00:10 UTC, 39 days old");
    expect(imageDates(crossed)).toBe("17 Nov 2026 to 18 Nov 2026");
    expect(imageDates(flood({ imaged_from: "2026-11-18T05:12:00Z" }))).toBe("18 Nov 2026");
  });

  it("gives hectares to the precision a small patch needs", () => {
    expect([0.05, 1.82, 9.79, 9.96, 251.93, 12_345.6].map(hectareWords)).toEqual(["under 0.1 ha", "1.8 ha", "9.8 ha", "10 ha", "252 ha", "12,346 ha"]);
  });

  it("names an unnamed area by its number, and lists an activation's countries as the activation's", () => {
    expect(areaTitle(flood())).toBe("Milagro");
    expect(areaTitle(flood({ aoi_name: null, aoi: 7 }))).toBe("Area 7");
    expect(countryWords(["Ecuador"])).toBe("Ecuador");
    expect(countryWords(["France", "Germany"])).toBe("activation over France, Germany");
    expect(countryWords([])).toBe("");
  });

  it("names the product, the later map and how much is drawn, never more than all of it", () => {
    expect(productWords(flood())).toBe("Delineation");
    expect(productWords(flood({ monitoring: 2 }))).toBe("Delineation, monitoring 2");
    expect(drawnWords(flood())).toBe("99 % of the mapped area; outlines simplified, off by up to 50 m");
    expect(drawnWords(flood({ within_m: 1200 }))).toContain("off by up to 1.2 km");
    expect(drawnWords(flood({ drawn_ha: 2800 }))).toContain("100 % of the mapped area");
    expect(drawnWords(flood({ mapped_ha: 100, drawn_ha: 112 }))).toBe("12 % more than the mapped area: simplified outlines, off by up to 50 m, take in small dry gaps");
    expect(shortWords(flood({ mapped_ha: 100, drawn_ha: 90 }))).toBeNull();
    const oneDrawn = { mapped_ha: 100, drawn_ha: 80, polygons: [[]] };
    expect(shortWords(flood({ ...oneDrawn, patches: 2 }))).toBe("Smaller patches are left out of this drawing, so it shows less than EMS mapped.");
    expect(shortWords(flood({ ...oneDrawn, patches: 1 }))).toBe("Its simplified outlines cover less than EMS mapped.");
    expect(drawnShare(flood({ mapped_ha: 100, drawn_ha: 89 }))).toBeCloseTo(0.89);
    expect(drawnShare(flood({ mapped_ha: 0, drawn_ha: 0 }))).toBe(1);
    expect(laterWords({ type: "GRA", imaged: "2026-10-09T09:32:00Z" }))
      .toBe("A later grading map (image of 9 Oct 2026) also covers this area; only delineations are drawn here.");
    expect(laterWords({ type: "FEP", imaged: "2026-10-09T09:32:00Z" })).toContain("A later first estimate map (image of 9 Oct 2026)");
  });

  it("credits EMS in its own form, and links only its activation's page", () => {
    expect(CREDIT_WORDS).toBe("Copernicus Emergency Management Service (© European Union)");
    expect(emsCredit(flood())).toBe("Copernicus Emergency Management Service (© 2026 European Union), [EMSR936] Milagro (AOI01): Delineation Map");
    expect(emsCredit(flood({ aoi_name: null, aoi: 12 }))).toContain("[EMSR936] (AOI12): Delineation Map");
    expect(activationUrl("EMSR936")).toBe("https://mapping.emergency.copernicus.eu/activations/EMSR936/");
  });
});

describe("what a card says of the check and the clock", () => {
  const trueAt = new Date(NOW - 2 * H), f = { ...flood(), imagedMs: NOW - 10 * 24 * H };
  it("says when the area is not drawn at the clock's time", () => {
    expect(notDrawnWords(f, trueAt, new Date(NOW))).toBeNull();
    for (const clock of [NOW - 11 * 24 * H, NOW + 8 * 24 * H]) {
      expect(notDrawnWords(f, trueAt, new Date(clock))).toBe("Not drawn at the clock's time: an extent is drawn from its image's time until 90 days after it, "
        + "and none once the clock is more than 7 days past the last check of the source.");
    }
  });
});

describe("the list's status line", () => {
  const facts = (over = {}) => ({
    floods: [flood()], shown: 1, trueAt: new Date("2026-12-27T22:00:00Z"), mirrorBuilt: new Date("2026-12-26T05:06:14Z"), receded: 0, partial: [] as string[], ...over,
  });
  const now = new Date(NOW);

  it("says how many are drawn, when the check was made and when the mirror was built", () => {
    expect(floodStatus(facts(), now)).toBe("1 drawn at the clock's time; checked as of 22:00 UTC, 1 hour ago. The mirror was last built on 26 Dec 2026.");
  });

  it("says that newer maps may be missing when the mirror itself has not been built for over a week", () => {
    const D = 24 * H, warning = "nothing newer has reached it, so newer maps may be missing";
    expect(floodStatus(facts({ mirrorBuilt: new Date(NOW - 7 * D) }), now)).not.toContain(warning);
    expect(floodStatus(facts({ mirrorBuilt: new Date(NOW - 8 * D) }), now)).toContain("The mirror was last built on 19 Dec 2026, over a week ago: " + warning + ".");
  });

  it("gives the check's day, once, when it is not today's", () => {
    const said = floodStatus(facts({ trueAt: new Date("2026-12-27T23:50:00Z") }), new Date("2026-12-28T00:10:00Z"));
    expect(said).toContain("checked as of 27 Dec 2026, 23:50 UTC, 20 minutes ago.");
    expect(said.match(/27 Dec 2026/g)).toHaveLength(1);
  });

  it("says what was left out, what is missing and that a check is late", () => {
    const said = floodStatus(facts({ receded: 2, partial: ["EMSR9: its shapes could not be read", "one more"] }), now);
    expect(said).toContain("In 2 more areas the newest delineation maps no flood, so none is drawn.");
    expect(said).toContain("Missing from the file: EMSR9: its shapes could not be read; one more.");
    expect(said).not.toContain("over two days old");
    expect(floodStatus(facts({ receded: 1 }), now)).toContain("In 1 more area the newest delineation");
    expect(floodStatus(facts({ trueAt: new Date(NOW - 49 * H) }), now)).toContain("This check is over two days old: newer maps may be missing.");
  });

  it("says what the file covers when none is drawn", () => {
    expect(floodStatus(facts({ shown: 0 }), now)).toContain(
      "None drawn at the clock's time: the file holds flood extents imaged on 18 Nov 2026, each drawn for 90 days from its image, "
      + "and none once the clock is more than 7 days past the check.");
    expect(floodStatus(facts({ floods: [], shown: 0 }), now)).toContain("None drawn: the newest check found no flood extent from the last 90 days that can be drawn.");
  });
});
