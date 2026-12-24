// The still picture of air traffic (fusion phase 7, stage 4): nothing at landing; its switch fetches aircraft.json
// once from this site; each aircraft is drawn where the scan heard it, for three hours, with a plate; a click on one
// opens its card with what its own report said and how far it has flown since; an aircraft's link turns the picture
// on. The file is made here for the test's own time.

import { expect, test, type Page } from "@playwright/test";
import { card, isoSecond, NOW_MS, openGlobe, seriousProblems } from "./globe-helpers";

/** Forty minutes before the test's now, to the second. */
const SCAN_MS = Math.floor((NOW_MS - 40 * 60_000) / 1000) * 1000;
const pad = (n: number) => String(n).padStart(2, "0");
const hhmm = (ms: number) => `${pad(new Date(ms).getUTCHours())}:${pad(new Date(ms).getUTCMinutes())}`;

const aircraftFile = JSON.stringify({
  feed: "aircraft", version: 1, generated: isoSecond(SCAN_MS + 200_000), true_at: isoSecond(SCAN_MS),
  source: "adsb.lol (a test file)", licence: "Open Database License (ODbL) 1.0", attribution: "Aircraft data: adsb.lol contributors, ODbL 1.0", partial: [],
  records: {
    scan: { from: isoSecond(SCAN_MS), seconds: 150, circles: Array.from({ length: 18 }, () => [55.8, 25.3, 463]), circles_asked: 18, aircraft: 3 },
    id: ["4ca7b5", "a00001", "~b00002"], callsign: ["RYR12AB", "FIN7", null], type: ["B738", "A21N", null],
    alt_ft: [36000, 12000, 2500], gs_kt: [450, 300, null], track: [90, 270, null],
    lat: [60.2, 60.0, 59.4], lon: [24.9, 22.0, 27.5], t: [0, 30, 60], source: ["adsb", "adsb", "mlat"],
  },
});

async function serveAircraft(page: Page): Promise<string[]> {
  const asked: string[] = [];
  await page.route("**/data/feeds/aircraft.json", (route) => {
    asked.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 200, contentType: "application/json", body: aircraftFile });
  });
  return asked;
}

const drawn = (page: Page) => page.evaluate(() => window.__eoatlas!.aircraftDrawn());
const plate = (page: Page) => page.getByRole("region", { name: "Key for the aircraft" });

async function aircraftOn(page: Page) {
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  const box = page.locator("#drawer").getByLabel("Aircraft over Europe");
  await box.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await box.check();
  await page.getByRole("button", { name: "Layers", exact: true }).click();
}

test("the picture asks nothing at landing; its switch fetches its file once and draws each aircraft, still, with a plate", async ({ page }) => {
  const asked = await serveAircraft(page);
  await openGlobe(page);
  await page.waitForTimeout(1500);
  expect(asked).toEqual([]);
  await aircraftOn(page);
  await expect.poll(async () => (await drawn(page))?.shown ?? 0, { timeout: 30_000 }).toBe(3);
  expect(asked).toEqual(["/data/feeds/aircraft.json"]);
  await expect(plate(page).locator(".plate-when")).toHaveText(new RegExp(`^3 aircraft heard by adsb\\.lol, as of ${hhmm(SCAN_MS)} UTC, 4\\d minutes ago\\.$`));
  await expect(page.getByText("Aircraft: adsb.lol contributors")).toBeAttached();
  expect(seriousProblems()).toEqual([]);
});

test("a click on an aircraft opens what its own report said, and how far it has flown since", async ({ page }) => {
  await serveAircraft(page);
  await openGlobe(page);
  await aircraftOn(page);
  await page.evaluate(() => window.__eoatlas!.lookFrom(24.9, 60.2, 300));
  await expect.poll(async () => (await drawn(page))?.points.some((p) => p.id === "air-4ca7b5") ?? false, { timeout: 30_000 }).toBe(true);
  const at = (await drawn(page))!.points.find((p) => p.id === "air-4ca7b5")!;
  const box = (await page.locator(".cesium-widget canvas").boundingBox())!;
  await page.mouse.click(box.x + at.x, box.y + at.y);
  const opened = card(page, "RYR12AB");
  await expect(opened).toBeVisible();
  await expect(opened.getByText(new RegExp(`Heard at ${hhmm(SCAN_MS)} UTC at 36,000 ft, 450 knots, heading 090°\\. That was 4\\d minutes ago\\.`))).toBeVisible();
  await expect(opened.getByText(/^At that speed it would have flown about 5\d0 km since\. The mark is where it was heard\.$/)).toBeVisible();
  await expect(opened.getByText("36,000 ft (11,000 m)")).toBeVisible();
  await expect.poll(async () => (await drawn(page))?.selected).toBe("4ca7b5");
  expect(new URL(page.url()).hash).toBe("#/?aircraft=4ca7b5");
});

test("an aircraft's link turns the picture on and opens its card; one no longer in it says so", async ({ page }) => {
  await serveAircraft(page);
  await openGlobe(page, "/#/?aircraft=a00001");
  await expect(card(page, "FIN7")).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => (await drawn(page))?.shown ?? 0, { timeout: 30_000 }).toBe(3);
  await page.goto("/#/?aircraft=c00009");
  await expect(card(page, "Aircraft C00009")).toBeVisible({ timeout: 30_000 });
  await expect(card(page, "Aircraft C00009").getByText(/^Not in the picture as of/)).toBeVisible();
});
