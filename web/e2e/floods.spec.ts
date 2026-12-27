import { expect, test, type Page } from "@playwright/test";
import { allowMs, card, hhmm, HOUR_MS, isoSecond, NOW_MS, openGlobe, seriousProblems, utcDay, utcMoment } from "./globe-helpers";

// Observed flood extents (Copernicus EMS): nothing at landing; the Events drawer or a link fetches the file once from
// this site; a row or a click inside a filled extent opens its card; fills are built only when the camera is close, one
// at a time and at most eight; switching off removes everything; a bad file is refused whole. The fixture is dated from
// now, never the committed sample.

const DAY_MS = 24 * HOUR_MS;
const square = (lon: number, lat: number, d: number) => [[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]];
const area = (activation: string, aoi: number, name: string, lon: number, lat: number, daysOld: number, over: object = {}, d = 0.2) => ({
  id: `${activation}-${aoi}`, activation, activation_name: "Flood in Testland", year: 2026, countries: ["Testland"], aoi, aoi_name: name,
  product: "DEL_PRODUCT", monitoring: 0, imaged: isoSecond(NOW_MS - daysOld * DAY_MS), imaged_from: null, sensors: ["Sentinel-1"],
  resolutions: ["10.0 m"], later: null, mapped_ha: 2706.45, drawn_ha: 2690, patches: 1, within_m: 40, centre: [lon, lat], bbox: [lon - d, lat - d, lon + d, lat + d],
  polygons: [[square(lon, lat, d)]], ...over,
});
// The first has a hole in its south-west quarter.
const PLAIN = { lon: 15, lat: 13 };
const RECENT = area("EMSR900", 1, "Test Plain", PLAIN.lon, PLAIN.lat, 2, { polygons: [[square(PLAIN.lon, PLAIN.lat, 0.2), square(PLAIN.lon - 0.1, PLAIN.lat - 0.1, 0.05)]] });
const OLD = area("EMSR899", 2, "Old Marsh", 25, 9, 39, {
  product: "DEL_MONIT02", monitoring: 2, drawn_ha: 2000, patches: 3, later: { type: "GRA", imaged: isoSecond(NOW_MS - 38 * DAY_MS) },
});
const fileOf = (areas: object[]) => ({
  feed: "floods", version: 1, generated: isoSecond(NOW_MS - HOUR_MS), true_at: isoSecond(NOW_MS - HOUR_MS),
  source: "Copernicus EMS, through a mirror", licence: "Free, full and open access", attribution: "Copernicus Emergency Management Service (© European Union)",
  partial: [], records: { mirror_built: isoSecond(NOW_MS - 20 * HOUR_MS), window_days: 90, receded: 1, undated: 0, beyond: 0, unread: [], undrawn: [], areas },
});
const FILE = fileOf([RECENT, OLD]);
/** Ten small areas side by side, the first at the middle of the view and each next one farther east. */
const CLUSTER = fileOf(Array.from({ length: 10 }, (_, i) => area("EMSR901", i + 1, `Field ${i + 1}`, PLAIN.lon + i * 0.05, PLAIN.lat, 2, {}, 0.02)));

async function serve(page: Page, body: object = FILE): Promise<string[]> {
  const asked: string[] = [];
  await page.route("**/data/feeds/floods.json", (route) => { asked.push(route.request().url()); return route.fulfill({ json: body }); });
  return asked;
}
const drawn = (page: Page) => page.evaluate(() => window.__eoatlas!.floodsDrawn());
const lookFrom = (page: Page, lon: number, lat: number, heightKm: number) =>
  page.evaluate(([a, b, h]) => window.__eoatlas!.lookFrom(a, b, h), [lon, lat, heightKm]);
const openEvents = async (page: Page, count: number) => {
  await page.getByRole("button", { name: "Events", exact: true }).click();
  const drawer = page.locator("#drawer");
  await expect(drawer.getByRole("status").filter({ hasText: `${count} drawn at the clock's time` })).toBeAttached({ timeout: 30_000 });
  return drawer;
};
const filled = (page: Page) => expect.poll(async () => (await drawn(page))?.filled ?? [], { timeout: 60_000 });
const credit = (page: Page) => page.locator(".credits");
const CREDIT_ON_SCREEN = "Flood extents: Copernicus Emergency Management Service (© European Union)";

test("the Events drawer fetches the extents once, and a row opens a card that says how far to trust it", async ({ page }) => {
  allowMs(150_000);
  const asked = await serve(page);
  await openGlobe(page);
  expect(asked).toEqual([]);
  const drawer = await openEvents(page, 2);
  const section = drawer.getByRole("region", { name: /Copernicus EMS observed flood extent/ });
  await expect(section.getByRole("checkbox", { name: "Show Copernicus EMS observed flood extent on the globe" })).toBeChecked();
  await expect(section).toContainText("Recent activations only, not a complete archive: the source begins at EMSR656 (March 2023)");
  await expect(section).toContainText("Copernicus Emergency Management Service (© European Union), EMSR900, EMSR899");
  const status = section.getByRole("status");
  await expect(status).toContainText(new RegExp(`checked as of ${utcMoment(NOW_MS - HOUR_MS)}, 1 hour ago\\.`));
  await expect(status).toContainText(`The mirror was last built on ${utcDay(NOW_MS - 20 * HOUR_MS)}.`);
  await expect(status).toContainText("In 1 more area the newest delineation maps no flood, so none is drawn.");
  const rows = section.getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Test Plain");
  await expect(rows.first()).toContainText("Testland · 2,706 ha · EMSR900");
  await expect(rows.first()).toContainText("2 days old");
  await expect(credit(page)).toContainText(CREDIT_ON_SCREEN);

  await section.getByRole("button", { name: /Test Plain/ }).click();
  const opened = card(page, "Test Plain");
  await expect(opened).toContainText("Flood extent · Copernicus EMS");
  const at = NOW_MS - 2 * DAY_MS;
  await expect(opened).toContainText(`Mapped from an image of ${utcDay(at)}, ${hhmm(at)} UTC, 2 days old: 2,706 ha of flooded area.`);
  await expect(opened).toContainText("Operational reference extent mapped by EMS from imagery, not a live measurement.");
  await expect(opened).not.toContainText("The water may have gone or moved since.");
  for (const words of ["EMSR900, Flood in Testland", "1, Test Plain", "Delineation", "Sentinel-1; 10.0 m", "99 % of the mapped area; outlines simplified, off by up to 40 m",
    "Copernicus Emergency Management Service (© European Union), EMSR900", "areas must not be added up", "not from EMS itself",
    "Copernicus Emergency Management Service (© 2026 European Union), [EMSR900] Test Plain (AOI01): Delineation Map"]) {
    await expect(opened).toContainText(words);
  }
  await expect(opened.getByRole("link", { name: "EMS’s page for EMSR900" })).toHaveAttribute("href", "https://mapping.emergency.copernicus.eu/activations/EMSR900/");
  expect(page.url()).toContain("#/?flood=EMSR900-1");
  expect(asked).toHaveLength(1);
  expect(seriousProblems()).toEqual([]);
});

test("fills are built only when the camera is close, one area at a time, and at most eight", async ({ page }) => {
  allowMs(180_000);
  await serve(page, CLUSTER);
  await openGlobe(page);
  await openEvents(page, 10);
  expect(await drawn(page)).toMatchObject({ areas: 10, built: [], building: [], filled: [] });
  await page.evaluate(() => {
    const seen = window as unknown as { mostBuilding: number };
    seen.mostBuilding = 0;
    const look = () => { seen.mostBuilding = Math.max(seen.mostBuilding, window.__eoatlas?.floodsDrawn()?.building.length ?? 0); requestAnimationFrame(look); };
    look();
  });
  await lookFrom(page, PLAIN.lon, PLAIN.lat, 100);
  await expect.poll(async () => (await drawn(page))!.built.length, { timeout: 120_000 }).toBe(8);
  // The eight nearest the camera, and no more once it has settled.
  await filled(page).toHaveLength(8);
  const settled = await drawn(page);
  expect([...settled!.built].sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((i) => `EMSR901-${i}`));
  expect(settled!.building).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { mostBuilding: number }).mostBuilding)).toBe(1);
  // Over the other end, the farthest are let go for the two not yet built.
  await lookFrom(page, PLAIN.lon + 0.45, PLAIN.lat, 100);
  await expect.poll(async () => (await drawn(page))!.built.includes("EMSR901-10"), { timeout: 60_000 }).toBe(true);
  expect((await drawn(page))!.built).not.toContain("EMSR901-1");
  // From high up the shapes are not shown, only the marks.
  await lookFrom(page, PLAIN.lon, PLAIN.lat, 3_000);
  await filled(page).toEqual([]);
  expect((await drawn(page))!.areas).toBe(10);
  expect(seriousProblems()).toEqual([]);
});

test("a click inside a filled extent opens its card, and one in its hole does not", async ({ page }) => {
  allowMs(150_000);
  await serve(page);
  await openGlobe(page);
  await openEvents(page, 2);
  await page.getByRole("button", { name: "Events", exact: true }).click();
  await expect(page.locator("#drawer")).toHaveCount(0);
  const click = async (lon: number, lat: number) => {
    await lookFrom(page, PLAIN.lon, PLAIN.lat, 100);
    await filled(page).toContain(RECENT.id);
    const at = await page.evaluate(([a, b]) => window.__eoatlas!.pageXYOf(a, b, 0), [lon, lat]);
    await page.mouse.click(at!.x, at!.y);
  };
  await click(PLAIN.lon - 0.1, PLAIN.lat - 0.1);
  await expect(page.getByRole("complementary")).toBeVisible();
  await expect(card(page, "Test Plain")).toHaveCount(0);
  await page.getByRole("button", { name: "Close the card" }).click();
  await expect(page.getByRole("complementary")).toHaveCount(0);
  await click(PLAIN.lon + 0.1, PLAIN.lat + 0.1);
  await expect(card(page, "Test Plain")).toBeVisible();
  await expect.poll(async () => (await drawn(page))!.selected).toBe(RECENT.id);
  expect(seriousProblems()).toEqual([]);
});

test("a link opens an area's card; an image over seven days old says the water may have gone", async ({ page }) => {
  allowMs(150_000);
  const asked = await serve(page);
  await openGlobe(page, `/#/?flood=${OLD.id}`);
  const opened = card(page, "Old Marsh");
  await expect(opened).toBeVisible({ timeout: 30_000 });
  await expect(opened).toContainText("39 days old");
  await expect(opened).toContainText("The water may have gone or moved since.");
  await expect(opened).toContainText("Delineation, monitoring 2");
  await expect(opened).toContainText("Smaller patches are left out");
  await expect(opened).toContainText(`A later grading map (image of ${utcDay(NOW_MS - 38 * DAY_MS)}) also covers this area; only delineations are drawn here.`);
  // The link lands close enough for the extent itself.
  await filled(page).toContain(OLD.id);
  expect(asked).toHaveLength(1);
});

test("switching off removes the marks, the fills and the credit; on again, the file is not asked twice", async ({ page }) => {
  allowMs(150_000);
  const asked = await serve(page);
  await openGlobe(page);
  const drawer = await openEvents(page, 2);
  await lookFrom(page, PLAIN.lon, PLAIN.lat, 100);
  await filled(page).toContain(RECENT.id);
  const toggle = drawer.getByLabel("Show Copernicus EMS observed flood extent on the globe");
  await toggle.uncheck();
  await expect.poll(() => drawn(page)).toBeNull();
  await expect(credit(page)).not.toContainText(CREDIT_ON_SCREEN);
  await expect(drawer.getByRole("button", { name: /Test Plain/ })).toHaveCount(0);
  await toggle.check();
  await filled(page).toContain(RECENT.id);
  await expect(credit(page)).toContainText(CREDIT_ON_SCREEN);
  expect(asked).toHaveLength(1);
  expect(seriousProblems()).toEqual([]);
});

test("with the clock before the images nothing is drawn, and the clock says why", async ({ page }) => {
  allowMs(150_000);
  // The clock goes back 30 days at most: both images are newer than the day it is taken to.
  await serve(page, fileOf([RECENT, area("EMSR902", 1, "Late Marsh", 25, 9, 10)]));
  await openGlobe(page);
  const drawer = await openEvents(page, 2);
  await drawer.getByRole("button", { name: /Test Plain/ }).click();
  await expect(card(page, "Test Plain")).not.toContainText("Not drawn at the clock's time");
  await page.evaluate(() => window.__eoatlas!.jumpDays(-20));
  await expect(card(page, "Test Plain")).toContainText("Not drawn at the clock's time: an extent is drawn from its image's time until 90 days after it");
  await expect.poll(async () => (await drawn(page))!.areas).toBe(0);
  await expect(drawer.getByRole("status").filter({ hasText: "None drawn at the clock's time: the file holds flood extents imaged from" })).toBeAttached();
  await expect(credit(page)).not.toContainText(CREDIT_ON_SCREEN);
  await page.getByRole("button", { name: "Clock", exact: true }).click();
  await expect(page.getByRole("group", { name: "Clock controls" })).toContainText(
    `observed flood extents, which cover the areas imaged from ${utcDay(NOW_MS - 10 * DAY_MS)} to ${utcDay(NOW_MS - 2 * DAY_MS)}`);
});

test("a floods file with more drawn than was mapped is refused whole, and says so", async ({ page }) => {
  await serve(page, fileOf([RECENT, { ...OLD, drawn_ha: 5_000 }]));
  await openGlobe(page);
  await page.getByRole("button", { name: "Events", exact: true }).click();
  const drawer = page.locator("#drawer");
  await expect(drawer.getByRole("status").filter({ hasText: "The flood extents did not load (The floods file is not in the expected form.)" })).toBeAttached({ timeout: 30_000 });
  await expect(drawer.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(drawer.getByRole("button", { name: /Test Plain/ })).toHaveCount(0);
  expect(await drawn(page)).toBeNull();
});

test("on a phone the list and the card fit without scrolling sideways", async ({ page }) => {
  allowMs(150_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await serve(page, fileOf([{ ...RECENT, activation_name: "Flood in the Autonomous Region of Bougainville and its outlying islands", countries: ["Papua New Guinea", "Solomon Islands"] }, OLD]));
  await openGlobe(page);
  const drawer = await openEvents(page, 2);
  const overflow = (selector: string) => page.locator(selector).evaluate((el) =>
    ({ inside: el.scrollWidth - el.clientWidth, past: Math.round(el.getBoundingClientRect().right) - window.innerWidth }));
  const row = drawer.getByRole("button", { name: /Test Plain/ });
  await row.scrollIntoViewIfNeeded();
  expect(await overflow("#drawer")).toMatchObject({ inside: 0 });
  await row.click();
  await expect(card(page, "Test Plain")).toBeVisible();
  await page.getByRole("button", { name: "Show the whole card" }).click();
  const fit = await overflow(".card");
  expect(fit.inside).toBeLessThanOrEqual(0);
  expect(fit.past).toBeLessThanOrEqual(0);
  expect(seriousProblems()).toEqual([]);
});
