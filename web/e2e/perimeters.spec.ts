import { expect, test, type Page } from "@playwright/test";
import { card, isoSecond, NOW_MS, openGlobe, seriousProblems } from "./globe-helpers";

// Mapped fire perimeters (fusion phase 4, stage 2): nothing at landing; the Events drawer, a wildfire's card or a link
// fetches the perimeters file once from this site; a perimeter on an EONET wildfire is told inside that wildfire's card;
// one on no wildfire has a mark, a row and a card of its own; a file with a vertex off the Earth is refused whole.

const ring = (lon: number, lat: number, d = 0.02) => [[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat - d]];
const perimeter = (id: string, name: string, lon: number, lat: number, over: object = {}) => ({
  id, name, acres: 1000, mapped_acres: 980.4, contained: 35, state: "NV", kind: "WF",
  discovered: isoSecond(NOW_MS - 5 * 86_400_000), updated: isoSecond(NOW_MS - 6 * 3_600_000), cause: "Natural", personnel: 120,
  complex: null, centre: [lon, lat], polygons: [[ring(lon, lat)]], ...over,
});
// The first sits on the fixture wildfire (EONET_9002 at 117° W, 39° N); the second on no event.
const ON_EVENT = perimeter("2026-NVBMD-000111", "Test Ridge", -117.0, 39.0);
const ALONE = perimeter("2026-UTFIF-000222", "Lonely Mesa", -111.5, 38.2, { state: "UT", contained: null });
const FILE = {
  feed: "perimeters", version: 1, generated: isoSecond(NOW_MS - 3_600_000), true_at: isoSecond(NOW_MS - 3_600_000),
  source: "NIFC WFIGS Interagency Perimeters, current", licence: "Public information", attribution: "Fire perimeters: NIFC, WFIGS interagency perimeters",
  partial: [], records: [ON_EVENT, ALONE],
};

async function serve(page: Page, body: object = FILE): Promise<string[]> {
  const asked: string[] = [];
  await page.route("**/data/feeds/perimeters.json", (route) => { asked.push(route.request().url()); return route.fulfill({ json: body }); });
  return asked;
}

test("the Events drawer fetches the perimeters once and opens one on no wildfire", async ({ page }) => {
  const asked = await serve(page);
  await openGlobe(page);
  expect(asked).toEqual([]);
  await page.getByRole("button", { name: "Events", exact: true }).click();
  const drawer = page.locator("#drawer");
  await expect(drawer.getByRole("status").filter({ hasText: "2 drawn at the clock's time, 1 of them on wildfires listed above" })).toBeAttached({ timeout: 30_000 });
  await drawer.getByRole("button", { name: /Lonely Mesa/ }).click();
  const opened = card(page, "Lonely Mesa");
  await expect(opened).toBeVisible();
  await expect(opened).toContainText("397 ha, containment not reported");
  await expect(opened).toContainText("Fire perimeters: NIFC, WFIGS interagency perimeters");
  expect(page.url()).toContain(`#/?perimeter=${ALONE.id}`);
  expect(asked).toHaveLength(1);
  expect(seriousProblems()).toEqual([]);
});

test("a wildfire's card tells the perimeter mapped on it", async ({ page }) => {
  const asked = await serve(page);
  await openGlobe(page, "/#/?event=eonet-EONET_9002");
  const fire = card(page, "Wildfire Test Ridge, Nye, Nevada");
  await expect(fire).toBeVisible({ timeout: 30_000 });
  const section = fire.getByRole("region", { name: "Mapped perimeter" });
  await expect(section).toContainText("Test Ridge: Mapped", { timeout: 30_000 });
  await expect(section).toContainText("397 ha, 35 % contained");
  expect(asked).toHaveLength(1);
});

test("a link to a perimeter opens its card once the file has answered", async ({ page }) => {
  await serve(page);
  await openGlobe(page, `/#/?perimeter=${ALONE.id}`);
  await expect(card(page, "Lonely Mesa")).toBeVisible({ timeout: 30_000 });
});

test("a perimeters file with a vertex off the Earth is refused whole, and says so", async ({ page }) => {
  const bad = { ...FILE, records: [ON_EVENT, { ...ALONE, polygons: [[[[-111, 38], [200, 38], [-111, 39], [-111, 38]]]] }] };
  await serve(page, bad);
  await openGlobe(page);
  await page.getByRole("button", { name: "Events", exact: true }).click();
  const drawer = page.locator("#drawer");
  await expect(drawer.getByRole("status").filter({ hasText: "The mapped perimeters did not load (The perimeters file is not in the expected form.)" })).toBeAttached({ timeout: 30_000 });
  await expect(drawer.getByRole("button", { name: "Try again" }).last()).toBeVisible();
});
