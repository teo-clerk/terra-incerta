import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { allowMs, card, HOUR_MS, isoSecond, NOW_MS, openGlobe, seriousProblems } from "./globe-helpers";

// Following a station with its model (fusion phase 3, stage 6): no model is fetched at landing or when the stations
// class is switched on; "Follow it" on the ISS's card fetches the ISS's model once from this site (Draco geometry and
// WebP pictures, decoded under the page's content security policy), the camera follows it a few hundred metres away,
// the card credits the model, and closing the card lets go and removes it.

type FeedFile = { true_at: string; generated: string; records: { epoch: number[] } };
const file = JSON.parse(readFileSync("public/data/feeds/catalogue.json", "utf8")) as FeedFile;
const shift = NOW_MS - 2 * HOUR_MS - Date.parse(file.true_at);
const CATALOGUE = { ...file, generated: isoSecond(NOW_MS - HOUR_MS), true_at: isoSecond(Date.parse(file.true_at) + shift), records: { ...file.records, epoch: file.records.epoch.map((e) => e + shift) } };

async function serve(page: Page): Promise<string[]> {
  const models: string[] = [];
  page.on("request", (r) => { if (/\.glb(\?|$)/.test(r.url())) models.push(new URL(r.url()).pathname); });
  await page.route("**/data/feeds/*.json", (route) => route.fulfill({ json: CATALOGUE }));
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __csp: string[] }).__csp = seen;
    document.addEventListener("securitypolicyviolation", (e) => seen.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  return models;
}

const tracked = (page: Page) => page.evaluate(() => window.__eoatlas!.tracked());

test("the ISS's card follows it with its model, fetched only then, and lets go when the card closes", async ({ page }) => {
  allowMs(180_000);
  const models = await serve(page);
  await openGlobe(page);
  await page.getByRole("button", { name: "Satellites", exact: true }).click();
  const drawer = page.locator("#drawer");
  await drawer.locator("#catalogue-stations").check();
  await expect(drawer.getByRole("status").filter({ hasText: "The catalogue is loaded." })).toBeAttached({ timeout: 60_000 });
  await drawer.getByRole("searchbox", { name: /Find one by name or catalogue number/ }).fill("zarya");
  await drawer.getByRole("button", { name: /ISS \(ZARYA\)/ }).click();
  const opened = card(page, "ISS (ZARYA)");
  await expect(opened).toBeVisible();
  expect(models, "no model at landing, with the class on, or when the card opens").toEqual([]);

  // Pressed at once, while the camera still flies to the station from opening its card.
  const follow = opened.getByRole("button", { name: "Follow it" });
  await follow.click();
  await expect(follow).toHaveAttribute("aria-pressed", "true");
  await expect(opened.getByText(/Drawn at true scale where SGP4 puts it/)).toBeVisible({ timeout: 90_000 });
  await expect(opened.getByRole("status").filter({ hasText: "Following it, with its model." })).toBeAttached();
  await expect(opened).toContainText("Model: NASA");
  // The follow holds as the station moves on (7.7 km a second).
  await page.waitForTimeout(3000);
  expect(models.map((m) => m.split("/").slice(-2).join("/"))).toEqual(["models/iss.glb"]);

  const view = await tracked(page);
  expect(view.id).toBe("follow-25544");
  expect(view.distanceM).toBeGreaterThan(250);
  expect(view.distanceM).toBeLessThan(800);
  expect(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);
  // The station's own catalogue point steps aside for its model, and the other stations stay.
  const points = await page.evaluate(() => window.__eoatlas!.catalogue().points.map((p) => p.label));
  expect(points).not.toContain("ISS (ZARYA)");
  expect((await page.evaluate(() => window.__eoatlas!.catalogue().stats.catalogue!.drawn))).toBeGreaterThan(5);

  await opened.getByRole("button", { name: "Close the card" }).click();
  await expect.poll(() => tracked(page).then((t) => t.id)).toBeNull();
  // Let go, the camera flies back out over the station instead of staying a few hundred metres from where it was.
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.cameraHeightKm()), { timeout: 20_000 }).toBeGreaterThan(1500);
  expect(seriousProblems()).toEqual([]);
});
