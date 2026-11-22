import { expect, test, type Page } from "@playwright/test";
import { openGlobe, seriousProblems } from "./globe-helpers";

// The real star sky (phase 2 of the fusion): the Yale Bright Star Catalogue over the ESO Milky Way, composed in the
// browser into Cesium's sky box. Its files come from this site only when it is switched on; Sirius must shine at its
// place for the clock's date, not at the catalogue's year-2000 place a third of a degree away.

type Rgb = [number, number, number];
const SIRIUS = { ra: 101.287, dec: -16.716 };
const ROW = 61;
const luma = ([r, g, b]: Rgb) => 0.299 * r + 0.587 * g + 0.114 * b;
const skyFiles = (urls: string[]) => urls.filter((u) => /\/data\/sky\//.test(u));
const skyDrawn = (page: Page) => page.evaluate(() => window.__eoatlas!.skyDrawn());
const skySwitch = (page: Page) => page.locator("#drawer").getByLabel("Stars and the Milky Way");

/** The centre row with the camera aimed at Sirius, 20° across, at its precessed place or its J2000 one. At 20° the
 * 0.29° between the two is about 21 pixels, five times the star's σ. (Narrower views are right on a real GPU, checked
 * from 4° to 40°, but the software renderer the tests use loses precision on Cesium's 10¹⁰ m sky cube below about
 * 15°.) */
async function sirius(page: Page, precess: boolean): Promise<Rgb[]> {
  await page.evaluate(([ra, dec, p]) => window.__eoatlas!.aimAtSky(ra, dec, 20, p), [SIRIUS.ra, SIRIUS.dec, precess] as const);
  const row = await page.evaluate((n) => window.__eoatlas!.centreRow(n), ROW);
  expect(row).not.toBeNull();
  return row as Rgb[];
}

async function openLayers(page: Page) {
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await skySwitch(page).scrollIntoViewIfNeeded();
}

test("the sky is fetched only when switched on, and Sirius shines at its place for the clock's date", async ({ page }) => {
  test.setTimeout(150_000);
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await openGlobe(page);
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await page.waitForTimeout(1500);
  expect(skyFiles(requests)).toEqual([]);
  expect(await skyDrawn(page)).toBe(false);

  await openLayers(page);
  await skySwitch(page).check();
  await expect.poll(() => skyDrawn(page), { timeout: 60_000 }).toBe(true);
  // The catalogue and the six faces, all from this site.
  expect(skyFiles(requests)).toHaveLength(7);
  expect(skyFiles(requests).every((u) => new URL(u).host === new URL(page.url()).host)).toBe(true);

  const here = await sirius(page, true);
  const middle = here[(ROW - 1) / 2];
  expect(luma(middle)).toBeGreaterThan(120);
  expect(luma(here[0])).toBeLessThan(40);
  expect(luma(here[ROW - 1])).toBeLessThan(40);
  // Aimed at the catalogue's year-2000 place instead, the centre misses the star.
  const then = await sirius(page, false);
  expect(luma(then[(ROW - 1) / 2])).toBeLessThan(luma(middle) / 3);

  // The glow is the right way up against the stars: the galactic centre in Sagittarius is bright, the north galactic
  // pole dark (the median of the row, so a star on it does not count).
  const glowAt = async (ra: number, dec: number) => {
    await page.evaluate(([r, d]) => window.__eoatlas!.aimAtSky(r, d, 40, false), [ra, dec] as const);
    const row = (await page.evaluate((n) => window.__eoatlas!.centreRow(n), 201)) as Rgb[];
    return row.map(luma).sort((x, y) => x - y)[100];
  };
  const centre = await glowAt(266.4, -28.9);
  const pole = await glowAt(192.86, 27.13);
  expect(centre).toBeGreaterThan(pole + 8);

  // Credited in the data attribution while it shows.
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await page.getByRole("button", { name: "Data attribution" }).click();
  await expect(page.locator(".cesium-credit-lightbox")).toContainText("ESO/S. Brunier");
  await expect(page.locator(".cesium-credit-lightbox")).toContainText("Yale Bright Star Catalogue");
  await page.keyboard.press("Escape");

  await openLayers(page);
  await skySwitch(page).uncheck();
  await expect.poll(() => skyDrawn(page)).toBe(false);
  expect(seriousProblems()).toEqual([]);
});

test("console mode turns the sky on, and leaving it gives back the visitor's own choice", async ({ page }) => {
  test.setTimeout(150_000);
  await openGlobe(page);
  await page.getByRole("button", { name: "Console", exact: true }).click();
  await expect.poll(() => skyDrawn(page), { timeout: 60_000 }).toBe(true);
  await openLayers(page);
  await expect(skySwitch(page)).toBeChecked();
  await expect(skySwitch(page)).toBeDisabled();
  await expect(page.locator("#layers-sky-note")).toHaveText("On while console mode is on.");

  await page.getByRole("button", { name: "Console", exact: true }).click();
  await expect.poll(() => skyDrawn(page)).toBe(false);
  await expect(skySwitch(page)).not.toBeChecked();
  await expect(skySwitch(page)).toBeEnabled();
  // Chosen by the visitor, it stays on after console mode is left.
  await skySwitch(page).check();
  await page.getByRole("button", { name: "Console", exact: true }).click();
  await page.getByRole("button", { name: "Console", exact: true }).click();
  await expect.poll(() => skyDrawn(page)).toBe(true);
  await expect(skySwitch(page)).toBeChecked();
});
