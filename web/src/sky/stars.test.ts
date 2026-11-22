// Ported from God's Eye View 0.3.0 (MIT, © 2026 Bilawal Sidhu): src/sky/stars.test.mjs
// Changes: vitest instead of node:test; the vertex-buffer test became one for decoded stars; the pack is validated.

import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  STAR_LIMIT_MAGNITUDE, STAR_MAX_SIGMA_PX, STAR_MIN_ALPHA, STAR_MIN_SIGMA_PX,
  bvToRgb, bvToTemperature, decodeStars, isStarPack, raDecToUnitVector, starAppearance, starBrightness,
} from "./stars";

const close = (actual: number, expected: number, epsilon = 1e-9) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(epsilon);
const skyFile = (name: string) => new URL(`../../public/data/sky/${name}`, import.meta.url);

describe("star positions and looks", () => {
  it("maps right ascension and declination onto the ICRF axes", () => {
    const equinox = raDecToUnitVector(0, 0);
    close(equinox[0], 1); close(equinox[1], 0); close(equinox[2], 0);
    const sixHours = raDecToUnitVector(90, 0);
    close(sixHours[0], 0); close(sixHours[1], 1);
    close(raDecToUnitVector(123, 90)[2], 1);
    const south = raDecToUnitVector(200, -30);
    close(Math.hypot(...south), 1);
    close(south[2], -0.5);
  });

  it("grows brighter with each magnitude and stops at the catalogue's limit", () => {
    close(starBrightness(STAR_LIMIT_MAGNITUDE), 1);
    close(starBrightness(STAR_LIMIT_MAGNITUDE + 1.5), 1);
    close(starBrightness(STAR_LIMIT_MAGNITUDE - 5), 10);
    close(starBrightness(Number.NaN), 1);
  });

  it("never draws a brighter star smaller or fainter, and clamps both ends", () => {
    let previous = starAppearance(8);
    expect(previous).toEqual({ sigmaPx: STAR_MIN_SIGMA_PX, alpha: STAR_MIN_ALPHA });
    for (let vmag = 7.5; vmag >= -1.5; vmag -= 0.25) {
      const next = starAppearance(vmag);
      expect(next.sigmaPx).toBeGreaterThanOrEqual(previous.sigmaPx);
      expect(next.alpha).toBeGreaterThanOrEqual(previous.alpha);
      previous = next;
    }
    const sirius = starAppearance(-1.46);
    expect(sirius.alpha).toBe(1);
    expect(sirius.sigmaPx).toBeLessThanOrEqual(STAR_MAX_SIGMA_PX);
    expect(sirius.sigmaPx).toBeGreaterThan(starAppearance(2).sigmaPx);
  });

  it("colours stars from blue-white to orange by B−V, with the peak channel at 1", () => {
    close(bvToTemperature(0.65), 5_800, 120);
    close(bvToTemperature(0), 10_100, 200);
    const hot = bvToRgb(-0.3), sunLike = bvToRgb(0.65), cool = bvToRgb(1.6);
    for (const rgb of [hot, sunLike, cool]) {
      close(Math.max(...rgb), 1);
      expect(Math.min(...rgb)).toBeGreaterThan(0.5);
    }
    expect(hot[2]).toBeGreaterThan(hot[0]);
    expect(cool[0]).toBeGreaterThan(cool[2]);
    expect(bvToRgb(null)).toEqual(bvToRgb(0.6));
    expect(bvToRgb(9)).toEqual(bvToRgb(2));
  });
});

describe("the catalogue pack", () => {
  it("decodes each star once, with its direction, size, opacity and colour", () => {
    const stars = decodeStars({ meta: { count: 2 }, stars: [0, 0, 1, 0.5, 90, 45, 3, null] });
    expect(stars).toHaveLength(2);
    expect(stars[0].dir).toEqual([1, 0, 0]);
    close(stars[1].dir[1], Math.SQRT1_2, 1e-12);
    close(stars[1].dir[2], Math.SQRT1_2, 1e-12);
    expect(stars[0].sigmaPx).toBe(starAppearance(1).sigmaPx);
    expect(stars[1].rgb).toEqual(bvToRgb(null));
  });

  it("refuses a pack that is not one: wrong shape, a ragged list, or non-numbers where positions go", () => {
    expect(isStarPack({ meta: { count: 1 }, stars: [1, 2, 3, 0.1] })).toBe(true);
    for (const bad of [null, [], { stars: [1, 2, 3] }, { meta: {}, stars: "x" }, { meta: {}, stars: [1, 2, 3, 4, 5] }, { meta: {}, stars: ["1", 2, 3, 4] }]) {
      expect(isStarPack(bad)).toBe(false);
    }
  });

  it("refuses places and magnitudes off the sky, and a list far longer than any star catalogue", () => {
    for (const stars of [[400, 2, 3, 0.1], [1, 95, 3, 0.1], [1, 2, 30, 0.1], [1, 2, 3, 9]]) {
      expect(isStarPack({ meta: {}, stars })).toBe(false);
    }
    expect(isStarPack({ meta: {}, stars: new Array(4 * 20_001).fill(1) })).toBe(false);
  });

  it("holds the Yale Bright Star Catalogue, with Sirius the brightest", () => {
    const pack: unknown = JSON.parse(readFileSync(skyFile("bright_stars.json"), "utf8"));
    expect(isStarPack(pack)).toBe(true);
    if (!isStarPack(pack)) return;
    expect(pack.stars.length).toBe(9096 * 4);
    let brightest = 0;
    for (let i = 0; i < pack.stars.length; i += 4) {
      const [ra, dec, vmag] = pack.stars.slice(i, i + 3) as number[];
      expect(ra >= 0 && ra < 360 && dec >= -90 && dec <= 90).toBe(true);
      if (vmag < (pack.stars[brightest + 2] as number)) brightest = i;
    }
    // Sirius, α CMa: 06h45m08.9s −16°42′58″, V = −1.46.
    expect(pack.stars.slice(brightest, brightest + 4)).toEqual([101.287, -16.716, -1.46, 0]);
  });

  it("keeps the sky's files small: the catalogue and the six faces under 400 kB", () => {
    const files = ["bright_stars.json", ...["px", "nx", "py", "ny", "pz", "nz"].map((f) => `milkyway_${f}.webp`)];
    const total = files.reduce((sum, name) => sum + statSync(skyFile(name)).size, 0);
    expect(total).toBeLessThan(400 * 1024);
  });
});
