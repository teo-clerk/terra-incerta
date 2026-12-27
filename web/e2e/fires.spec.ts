import { expect, test, type Page } from "@playwright/test";
import { card, isoSecond, NOW_MS, openGlobe, seriousProblems } from "./globe-helpers";

// FIRMS's fires (fusion phase 4, stage 3): nothing at landing; the Events drawer, a wildfire's card or a link fetches
// the fires file once from this site; a fire near an EONET wildfire is counted in that wildfire's card; one near none
// has a card of its own whose "See the newest picture here" opens the ground there; a file with a place off the Earth
// is refused whole.

const MIN = 60_000;
const BASE = Math.floor((NOW_MS - 6 * 3_600_000) / MIN) * MIN;
// The first is on the fixture wildfire (EONET_9002 at 117° W, 39° N); the second, in Western Australia, on no event.
const RECORDS = {
  base: isoSecond(BASE), grid_deg: 0.05, detections: 40, fires: 2,
  id: ["f12001", "f12002"], lat: [39.02, -19.0], lon: [-117.01, 122.3], span_km: [3.1, 6.4], area_km: [0, 0], n: [6, 34],
  frp_max: [12.5, 56.0], frp_sum: [40.2, 410.5], first: [0, 30], last: [240, 300], sats: [1, 1 | 2 | 4], night: [0, 12],
};
const FILE = {
  feed: "fires", version: 1, generated: isoSecond(NOW_MS - 30 * MIN), true_at: isoSecond(BASE + 300 * MIN),
  source: "NASA FIRMS active fires, the last 24 hours", licence: "NASA supports full and open sharing of data",
  attribution: "Active fire data: NASA FIRMS (LANCE, ESDIS)", partial: [], records: RECORDS,
};

async function serve(page: Page, body: object = FILE): Promise<string[]> {
  const asked: string[] = [];
  await page.route("**/data/feeds/fires.json", (route) => { asked.push(route.request().url()); return route.fulfill({ json: body }); });
  return asked;
}

test("the Events drawer fetches the fires once, opens one on no wildfire, and its ground", async ({ page }) => {
  const asked = await serve(page);
  await openGlobe(page);
  expect(asked).toEqual([]);
  await page.getByRole("button", { name: "Events", exact: true }).click();
  const drawer = page.locator("#drawer");
  await expect(drawer.getByRole("status").filter({ hasText: "2 fires drawn at the clock's time, from 40 detections" })).toBeAttached({ timeout: 30_000 });
  // The day is said once and the age once, also just after midnight UTC, when the file is yesterday's.
  await expect(drawer.getByRole("status").filter({ hasText: /in the 24 hours to \d\d:\d\d UTC on \d{1,2} \w{3} \d{4} \((?:just now|\d+ (?:minute|hour|day)s? ago)\);/ })).toBeAttached();
  await expect(drawer.getByRole("status").filter({ hasText: "1 near a wildfire listed above" })).toBeAttached();
  await drawer.getByText("List the 1 strongest with no wildfire above").click();
  await drawer.getByRole("button", { name: /34 detections/ }).click();
  const opened = page.getByRole("complementary").filter({ hasText: "Fire · NASA FIRMS" });
  await expect(opened).toBeVisible();
  await expect(opened).toContainText("Seen 34 times by VIIRS on NOAA-20 and NOAA-21 and MODIS on Terra");
  await expect(opened).toContainText("strongest 56 MW");
  await expect(opened).toContainText("Active fire data: NASA FIRMS (LANCE, ESDIS)");
  expect(page.url()).toContain("#/?fire=f12002");
  await opened.getByRole("button", { name: "See the newest picture here" }).click();
  await expect.poll(() => page.url()).toContain("lat=-19.0");
  expect(asked).toHaveLength(1);
  expect(seriousProblems()).toEqual([]);
});

test("a wildfire's card counts the detections near it", async ({ page }) => {
  await serve(page);
  await openGlobe(page, "/#/?event=eonet-EONET_9002");
  const fire = card(page, "Wildfire Test Ridge, Nye, Nevada");
  await expect(fire).toBeVisible({ timeout: 30_000 });
  const section = fire.getByRole("region", { name: "Seen burning from orbit" });
  await expect(section).toContainText("NASA FIRMS: 6 detections within 10 km", { timeout: 30_000 });
  await expect(section).toContainText("strongest 13 MW");
});

test("a link to a fire opens its card once the file has answered", async ({ page }) => {
  await serve(page);
  await openGlobe(page, "/#/?fire=f12002");
  await expect(page.getByRole("complementary").filter({ hasText: "Fire · NASA FIRMS" })).toBeVisible({ timeout: 30_000 });
});

test("a fires file with a place off the Earth is refused whole, and says so", async ({ page }) => {
  await serve(page, { ...FILE, records: { ...RECORDS, lat: [39.02, -95] } });
  await openGlobe(page);
  await page.getByRole("button", { name: "Events", exact: true }).click();
  await expect(page.locator("#drawer").getByRole("status").filter({ hasText: "The fire detections did not load (The fires file is not in the expected form.)" }))
    .toBeAttached({ timeout: 30_000 });
});

test("the clock's popover says when the fire detections have nothing at its time", async ({ page }) => {
  await serve(page);
  await openGlobe(page);
  await page.getByRole("button", { name: "Events", exact: true }).click();
  await expect(page.locator("#drawer").getByRole("status").filter({ hasText: "2 fires drawn" })).toBeAttached({ timeout: 30_000 });
  await page.getByRole("button", { name: "Clock", exact: true }).click();
  const pop = page.getByRole("group", { name: "Clock controls" });
  // Other feeds' committed samples may be too old for the clock's time and be named in the same sentence.
  await expect(pop).not.toContainText("fire detections, which cover");
  await pop.getByRole("button", { name: "Back one day" }).click();
  await expect(pop).toContainText(/Nothing at this time from .*fire detections, which cover the 24 hours to/);
});
