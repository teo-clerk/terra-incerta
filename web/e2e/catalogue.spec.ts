import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { card, HOUR_MS, isoSecond, NOW_MS, openGlobe, seriousProblems } from "./globe-helpers";

// The satellite catalogue (phase 3, stage 2): off at landing with nothing fetched, a class switched on fetches its file
// and draws its points. Starlink failed the frame gate and is not offered; its file is never fetched. The committed
// samples are served with their epochs moved to two hours before the test's own time, so their age never empties them.

type Feed = "catalogue" | "starlink";
type FeedFile = { true_at: string; generated: string; records: { epoch: number[]; norad: number[]; name: string[] } };

function shifted(feed: Feed): FeedFile {
  const file = JSON.parse(readFileSync(`public/data/feeds/${feed}.json`, "utf8")) as FeedFile;
  const shift = NOW_MS - 2 * HOUR_MS - Date.parse(file.true_at);
  return {
    ...file, generated: isoSecond(NOW_MS - HOUR_MS), true_at: isoSecond(Date.parse(file.true_at) + shift),
    records: { ...file.records, epoch: file.records.epoch.map((e) => e + shift) },
  };
}
const FILES: Record<Feed, FeedFile> = { catalogue: shifted("catalogue"), starlink: shifted("starlink") };

/** Serves the shifted files (after ``delayMs``) and records every request for a feed file or the catalogue's code. */
async function serveCatalogue(page: Page, { delayMs = 0 } = {}): Promise<string[]> {
  const asked: string[] = [];
  page.on("request", (r) => { if (/\/data\/feeds\/|loadCatalogue-/.test(r.url())) asked.push(new URL(r.url()).pathname); });
  await page.route("**/data/feeds/*.json", async (route) => {
    const feed = new URL(route.request().url()).pathname.split("/").at(-1)!.replace(".json", "") as Feed;
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    await route.fulfill({ json: FILES[feed] });
  });
  return asked;
}

const stats = (page: Page) => page.evaluate(() => window.__eoatlas!.catalogue().stats);
const drawn = (page: Page, feed: Feed) => stats(page).then((s) => s[feed]?.drawn ?? -1);
const frames = (page: Page) => page.evaluate(() => window.__eoatlas!.frameStats().drawn);

async function openSatellites(page: Page) {
  await page.getByRole("button", { name: "Satellites", exact: true }).click();
  await expect(page.locator("#drawer").getByRole("heading", { name: "All satellites" })).toBeVisible();
}

test("the landing page and the Satellites tab fetch no feed and no catalogue code; a class fetches only the catalogue", async ({ page }) => {
  test.setTimeout(120_000);
  const asked = await serveCatalogue(page);
  await openGlobe(page);
  await openSatellites(page);
  const drawer = page.locator("#drawer");
  await expect(drawer.getByText("Fetched from this site when a class is switched on.")).toBeVisible();
  await page.waitForTimeout(1500);
  expect(asked).toEqual([]);

  await drawer.locator("#catalogue-navigation").check();
  await expect.poll(() => drawn(page, "catalogue"), { timeout: 60_000 }).toBeGreaterThan(20);
  await expect(drawer.getByText(/^Elements as of .* ago/).first()).toBeVisible();
  await expect(drawer.locator(".class-row", { has: page.locator("#catalogue-navigation") })).toContainText(/Navigation\s*\d+/);
  expect(asked.filter((p) => p.endsWith(".json"))).toEqual(["/data/feeds/catalogue.json"]);

  await expect(drawer.locator("#catalogue-starlink")).toHaveCount(0);
  await expect(drawer).toContainText("Starlink’s 11,000 satellites are left out");
  await drawer.locator("#catalogue-navigation").uncheck();
  await expect.poll(() => drawn(page, "catalogue"), { timeout: 20_000 }).toBe(0);
  expect(seriousProblems()).toEqual([]);
});

test("with the clock paused, a file arriving late still draws its points (the governor is woken)", async ({ page }) => {
  test.setTimeout(120_000);
  // Later than the click's own wake (a tail of at least a second): only the layer's own wake can draw it.
  await serveCatalogue(page, { delayMs: 4000 });
  await openGlobe(page);
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await openSatellites(page);
  await page.locator("#catalogue-weather").check();
  await page.waitForTimeout(2500);
  const before = await frames(page);
  await expect.poll(() => drawn(page, "catalogue"), { timeout: 60_000 }).toBeGreaterThan(10);
  expect(await frames(page)).toBeGreaterThan(before);
  expect(seriousProblems()).toEqual([]);
});

test("a drawn catalogue object opens its card from a click, with its age, its error not measured, and a link", async ({ page }) => {
  test.setTimeout(120_000);
  await serveCatalogue(page);
  await openGlobe(page);
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await openSatellites(page);
  await page.locator("#catalogue-weather").check();
  await expect.poll(() => drawn(page, "catalogue"), { timeout: 60_000 }).toBeGreaterThan(20);
  await page.getByRole("button", { name: "Satellites", exact: true }).click();
  const box = (await page.locator(".cesium-widget canvas").boundingBox())!;
  // An object well inside the canvas, alone within 30 px of every other mark, so one click opens it.
  const target = await page.evaluate(({ w, h }) => {
    const all = [...window.__eoatlas!.catalogue().points, ...window.__eoatlas!.satellitePoints(), ...window.__eoatlas!.eventPoints()];
    return window.__eoatlas!.catalogue().points.find((p) => p.x > w * 0.25 && p.x < w * 0.75 && p.y > h * 0.25 && p.y < h * 0.75
      && all.every((q) => q.id === p.id || Math.hypot(q.x - p.x, q.y - p.y) > 30)) ?? null;
  }, { w: box.width, h: box.height });
  expect(target, "an isolated object in the middle of the view").not.toBeNull();
  await page.mouse.click(box.x + target!.x, box.y + target!.y);
  const opened = card(page, target!.label);
  await expect(opened).toBeVisible();
  await expect(opened).toContainText("Weather");
  await expect(opened).toContainText(/Elements of .* before the clock's time/);
  await expect(opened).toContainText("Its position error is not measured: the curated satellites' is.");
  const norad = /^obj-catalogue-(\d+)$/.exec(target!.id)![1];
  await expect.poll(() => page.evaluate(() => window.location.hash)).toBe(`#/?object=${norad}`);
  expect(seriousProblems()).toEqual([]);
});

test("a link to an object opens its card from its own file only; one the file does not hold opens nothing", async ({ page }) => {
  test.setTimeout(120_000);
  const asked = await serveCatalogue(page);
  await openGlobe(page, "/#/?object=25544");
  await expect(card(page, "ISS (ZARYA)")).toBeVisible({ timeout: 60_000 });
  await expect(card(page, "ISS (ZARYA)")).toContainText("Crewed stations");
  expect(asked.filter((p) => p.endsWith(".json"))).toEqual(["/data/feeds/catalogue.json"]);
  await expect.poll(() => drawn(page, "catalogue")).toBe(1);

  // A Starlink link (Starlink is not drawn) is not one this page reads: it opens nothing and fetches nothing.
  await page.goto("/#/?starlink=44713");
  await page.waitForTimeout(1500);
  await expect(card(page, "ISS (ZARYA)")).toBeVisible();
  expect(asked.filter((p) => p.endsWith(".json"))).toEqual(["/data/feeds/catalogue.json"]);
  await page.goto("/#/?object=1");
  await expect.poll(() => page.evaluate(() => window.location.hash), { timeout: 60_000 }).toBe("#/");
  await expect(page.getByRole("complementary")).toHaveCount(0);
  expect(seriousProblems()).toEqual([]);
});

test("far from the elements' epochs the clock hides them, and the tab says how many and why", async ({ page }) => {
  test.setTimeout(120_000);
  await serveCatalogue(page);
  await openGlobe(page);
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await openSatellites(page);
  await page.locator("#catalogue-weather").check();
  await expect.poll(() => drawn(page, "catalogue"), { timeout: 60_000 }).toBeGreaterThan(10);
  await page.evaluate(() => window.__eoatlas!.jumpDays(-20));
  await expect.poll(() => drawn(page, "catalogue"), { timeout: 30_000 }).toBe(0);
  await expect(page.locator("#drawer")).toContainText(/\d+ not drawn at this time: their elements are more than 14 days from the clock's time\./);
  expect(seriousProblems()).toEqual([]);
});

test("the keyboard finds a catalogue object by name and opens its card, focus on its title", async ({ page }) => {
  test.setTimeout(120_000);
  await serveCatalogue(page);
  await openGlobe(page);
  await openSatellites(page);
  const drawer = page.locator("#drawer");
  await drawer.locator("#catalogue-stations").focus();
  await page.keyboard.press("Space");
  await expect(drawer.getByRole("status").filter({ hasText: "The catalogue is loaded." })).toBeAttached({ timeout: 60_000 });
  const finder = drawer.getByRole("searchbox", { name: /Find one by name or catalogue number/ });
  await finder.focus();
  await page.keyboard.type("zarya");
  await expect(drawer.getByRole("status").filter({ hasText: "1 found." })).toBeAttached();
  await page.keyboard.press("Tab");
  await expect(drawer.getByRole("button", { name: /ISS \(ZARYA\)/ })).toBeFocused();
  await page.keyboard.press("Enter");
  const opened = card(page, "ISS (ZARYA)");
  await expect(opened).toBeVisible();
  await expect(opened.getByRole("heading", { name: "ISS (ZARYA)" })).toBeFocused();
  await expect(opened).toContainText("NORAD number");
  await expect(opened).toContainText(/\d+ to \d+ km/);
  expect(seriousProblems()).toEqual([]);
});
