import { expect, test } from "@playwright/test";
import { card, openGlobe, seriousProblems } from "./globe-helpers";

// Riding an observation satellite (fusion phase 3, stage 6): the camera rides behind and above a Sentinel-2, and "See
// the newest picture here" opens the point card at the ground beneath with its own consent press; nothing reaches
// Element 84's catalogue or Amazon's archive before that press.

test("riding a Sentinel-2 frames it from behind and above, and opens the ground beneath without sending anything", async ({ page }) => {
  test.setTimeout(150_000);
  const sent: string[] = [];
  page.on("request", (r) => { if (/element84\.com|e84-earth-search/.test(r.url())) sent.push(r.url()); });
  await openGlobe(page, "/#/?sat=60989");
  const sat = card(page, /Sentinel-2C/);
  await expect(sat).toBeVisible({ timeout: 60_000 });
  await expect(sat.getByRole("button", { name: "See the newest picture here" })).toHaveCount(0);

  await sat.getByRole("button", { name: "Ride along" }).click();
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.tracked().id)).toBe("sat-60989");
  // 1,500 km behind and 900 km above: some 1,750 km from it.
  const settled = () => page.evaluate(() => { const d = window.__eoatlas!.tracked().distanceM ?? 0; return d > 1_600_000 && d < 1_900_000; });
  await expect.poll(settled, { timeout: 20_000 }).toBe(true);
  // And it stays there as the satellite moves on (7.5 km a second).
  await page.waitForTimeout(2000);
  expect(await settled()).toBe(true);

  await sat.getByRole("button", { name: "See the newest picture here" }).click();
  const point = page.getByRole("complementary").filter({ hasText: "A point on Earth" });
  await expect(point).toBeVisible();
  await expect(point.getByRole("button", { name: "See it at 10 m" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.tracked().id)).toBeNull();
  // Flown down over the ground it was above (2,400 km up, as for any opened place), not left beside the satellite.
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.cameraHeightKm()), { timeout: 20_000 }).toBeGreaterThan(2200);
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.cameraHeightKm()), { timeout: 20_000 }).toBeLessThan(2600);
  expect(sent, "nothing sent before the card's own press").toEqual([]);
  expect(seriousProblems()).toEqual([]);
});

test("satellites other than Sentinel-2 ride along without offering a picture beneath", async ({ page }) => {
  test.setTimeout(120_000);
  await openGlobe(page, "/#/?sat=49260");
  const sat = card(page, /Landsat 9/);
  await expect(sat).toBeVisible({ timeout: 60_000 });
  await sat.getByRole("button", { name: "Ride along" }).click();
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.tracked().id)).toBe("sat-49260");
  await expect(sat.getByRole("button", { name: "See the newest picture here" })).toHaveCount(0);
});
