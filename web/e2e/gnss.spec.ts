// The interference map (fusion phase 7, stage 4): nothing at landing; its switch fetches gnss.json once from this
// site; its cells are drawn for six hours after the scan with a plate; a click inside a red or amber cell opens the
// cell's card (the measured counts first), a click anywhere else the place's; the point card's Galileo line names the
// cell under it; a cell's link turns the map on. The file is made here for the test's own time (the committed sample
// is one daytime scan, drawn for six hours only), with cells the job's own 75 km grid made (fixtures/gnss-cells.json).

import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { allowMs, card, isoSecond, NOW_MS, openGlobe, seriousProblems } from "./globe-helpers";

type Cell = { id: string; lat: number; lon: number; aircraft: number; degraded: number; level: string };
const FIXTURE = JSON.parse(readFileSync("e2e/fixtures/gnss-cells.json", "utf8")) as { cells: Cell[]; aircraft: number; degraded: number };
/** Half an hour before the test's now, to the second. */
const SCAN_MS = Math.floor((NOW_MS - 30 * 60_000) / 1000) * 1000;
const HIGH = FIXTURE.cells.find((c) => c.level === "high")!;
const LOW = FIXTURE.cells.find((c) => c.level === "low" && c.aircraft >= 3)!;
const pad = (n: number) => String(n).padStart(2, "0");
const hhmm = (ms: number) => `${pad(new Date(ms).getUTCHours())}:${pad(new Date(ms).getUTCMinutes())}`;

const gnssFile = JSON.stringify({
  feed: "gnss", version: 1, generated: isoSecond(SCAN_MS + 200_000), true_at: isoSecond(SCAN_MS),
  source: "adsb.lol (a test file)", licence: "Open Database License (ODbL) 1.0", attribution: "Aircraft data: adsb.lol contributors, ODbL 1.0",
  partial: ["circles not scanned: 6"],
  records: {
    scan: { from: isoSecond(SCAN_MS), seconds: 150, circles: Array.from({ length: 12 }, () => [55.8, 25.3, 463]), circles_asked: 18,
      edge_km: 75, aircraft: FIXTURE.aircraft, degraded: FIXTURE.degraded },
    cells: FIXTURE.cells,
  },
});

async function serveGnss(page: Page): Promise<string[]> {
  const asked: string[] = [];
  await page.route("**/data/feeds/gnss.json", (route) => {
    asked.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 200, contentType: "application/json", body: gnssFile });
  });
  return asked;
}

const plate = (page: Page) => page.getByRole("region", { name: "Key for navigation reported by aircraft" });
const drawn = (page: Page) => page.evaluate(() => window.__eoatlas!.gnssDrawn());

async function mapOn(page: Page) {
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  const box = page.locator("#drawer").getByLabel("Navigation reported by aircraft");
  await box.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await box.check();
  await page.getByRole("button", { name: "Layers", exact: true }).click();
}

/** Looks straight down on a place and clicks the canvas where it is: its middle. */
async function clickPlace(page: Page, lat: number, lon: number) {
  await page.evaluate(([lo, la]) => window.__eoatlas!.lookFrom(lo, la, 400), [lon, lat]);
  await page.waitForTimeout(500);
  const box = (await page.locator(".cesium-widget canvas").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

test("the map asks nothing at landing; its switch fetches its file once from this site and draws each cell with a plate", async ({ page }) => {
  const asked = await serveGnss(page);
  await openGlobe(page);
  await page.waitForTimeout(1500);
  expect(asked).toEqual([]);
  await mapOn(page);
  await expect.poll(async () => (await drawn(page))?.shown ?? false, { timeout: 30_000 }).toBe(true);
  expect(asked).toEqual(["/data/feeds/gnss.json"]);
  const d = (await drawn(page))!;
  expect(d.cells).toBe(4);
  expect(d.shades).toEqual({ few: 1, low: 1, medium: 1, high: 1 });
  expect(d.alpha).toBe(1);
  await expect(plate(page).locator(".plate-when")).toHaveText(new RegExp(`^One scan of adsb\\.lol, as of ${hhmm(SCAN_MS)} UTC, 3\\d minutes ago\\.$`));
  await expect(plate(page).getByText("Under 3 aircraft", { exact: true })).toBeVisible();
  await expect(plate(page).getByText(/12 of 18 circles answered: the rest of Europe was not scanned\./)).toBeVisible();
  expect(seriousProblems()).toEqual([]);
});

test("a click in a red cell opens its counts first; its place is one press away and names the cell under Galileo", async ({ page }) => {
  allowMs(120_000);
  await serveGnss(page);
  await openGlobe(page);
  await mapOn(page);
  await expect.poll(async () => (await drawn(page))?.shown ?? false, { timeout: 30_000 }).toBe(true);
  await clickPlace(page, HIGH.lat, HIGH.lon);
  const cellCard = card(page, "3 of 10 aircraft reported low accuracy");
  await expect(cellCard).toBeVisible();
  await expect(cellCard.getByText(/^In one scan at \d\d:\d\d UTC, \d+ \w+ \d{4}, 10 aircraft were heard in this cell of about 14,600 km²; 3 of them reported low navigation accuracy\.$/)).toBeVisible();
  await expect(cellCard.getByText("High: 20 % after one aircraft is discounted (over 10 % is high in gpsjam.org's bands).")).toBeVisible();
  await expect.poll(async () => (await drawn(page))?.selected).toBe(HIGH.id);
  expect(new URL(page.url()).hash).toBe(`#/?cell=${encodeURIComponent(HIGH.id)}`);

  await cellCard.getByRole("button", { name: "This place's card" }).click();
  const point = page.getByRole("complementary");
  await expect(point.getByText("What is watching this place?")).toBeVisible();
  await point.getByText("What is watching this place?").click();
  await expect(point.getByText(/^In the scan at \d\d:\d\d UTC, 3 of the 10 aircraft heard near here reported low navigation accuracy \(high in gpsjam\.org's bands\)\./)).toBeVisible({ timeout: 60_000 });
  // And back to the cell's counts by keyboard, not only by a click on the globe.
  await point.getByRole("button", { name: "The cell’s counts" }).press("Enter");
  await expect(card(page, "3 of 10 aircraft reported low accuracy")).toBeVisible();
  expect(seriousProblems()).toEqual([]);
});

test("a cell's card outliving its switch says the map is off, and turns it back on", async ({ page }) => {
  await serveGnss(page);
  await openGlobe(page, `/#/?cell=${encodeURIComponent(HIGH.id)}`);
  const cellCard = card(page, "3 of 10 aircraft reported low accuracy");
  await expect(cellCard).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  const box = page.locator("#drawer").getByLabel("Navigation reported by aircraft");
  await box.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await box.uncheck();
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await expect.poll(async () => (await drawn(page)) ?? null).toBeNull();
  await expect(cellCard.getByText("The navigation map is off, so this cell is not drawn.")).toBeVisible();
  await cellCard.getByRole("button", { name: "Turn the map on" }).click();
  await expect.poll(async () => (await drawn(page))?.shown ?? false, { timeout: 30_000 }).toBe(true);
  await expect(cellCard.getByText("The navigation map is off, so this cell is not drawn.")).toHaveCount(0);
});

test("a click in a low cell opens the place's card, which says nothing of the map", async ({ page }) => {
  await serveGnss(page);
  await openGlobe(page);
  await mapOn(page);
  await expect.poll(async () => (await drawn(page))?.shown ?? false, { timeout: 30_000 }).toBe(true);
  await clickPlace(page, LOW.lat, LOW.lon);
  const point = page.getByRole("complementary");
  await expect(point.getByText("What is watching this place?")).toBeVisible();
  await expect(point.getByText(/aircraft reported low accuracy/)).toHaveCount(0);
  await expect.poll(async () => (await drawn(page))?.selected ?? null).toBeNull();
});

test("a cell's link turns the map on and opens its card; a day back, nothing is drawn and the clock says why", async ({ page }) => {
  await serveGnss(page);
  await openGlobe(page, `/#/?cell=${encodeURIComponent(HIGH.id)}`);
  await expect(card(page, "3 of 10 aircraft reported low accuracy")).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => (await drawn(page))?.shown ?? false, { timeout: 30_000 }).toBe(true);
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await page.getByRole("button", { name: "Clock", exact: true }).click();
  await page.getByRole("button", { name: "Back one day" }).click();
  await expect(page.getByText(/^Nothing at this time from aircraft navigation reports, which cover the six hours from a scan at \d\d:\d\d UTC, \d+ \w+ \d{4}\.$/)).toBeVisible();
  await expect(plate(page).locator(".plate-when")).toHaveText(/^Nothing at the clock's time: this map covers the six hours from a scan at/);
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await drawn(page))?.shown ?? true).toBe(false);
  await expect(card(page, "3 of 10 aircraft reported low accuracy").getByText("Not drawn at the clock's time: the map shows a scan for six hours after it.")).toBeVisible();
});
