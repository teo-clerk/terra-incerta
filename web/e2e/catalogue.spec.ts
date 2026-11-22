import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { card, HOUR_MS, isoSecond, NOW_MS, openGlobe, seriousProblems } from "./globe-helpers";

// The satellite catalogue (phase 3, stage 2): off at landing with nothing fetched, a class switched on fetches its file
// and draws its points. Starlink failed the frame gate and is not offered; its file is never fetched (nor published).
// The committed sample is served with its epochs moved to two hours before the test's own time, so their age never
// empties it.

type Feed = "catalogue" | "starlink";
type FeedFile = { true_at: string; generated: string; records: { epoch: number[]; norad: number[]; name: string[] } };

function shifted(): FeedFile {
  const file = JSON.parse(readFileSync("public/data/feeds/catalogue.json", "utf8")) as FeedFile;
  const shift = NOW_MS - 2 * HOUR_MS - Date.parse(file.true_at);
  return {
    ...file, generated: isoSecond(NOW_MS - HOUR_MS), true_at: isoSecond(Date.parse(file.true_at) + shift),
    records: { ...file.records, epoch: file.records.epoch.map((e) => e + shift) },
  };
}
const CATALOGUE = shifted();

/** Serves the shifted files (after ``delayMs``) and records every request for a feed file or the catalogue's code. */
async function serveCatalogue(page: Page, { delayMs = 0 } = {}): Promise<string[]> {
  const asked: string[] = [];
  page.on("request", (r) => { if (/\/data\/feeds\/|loadCatalogue-/.test(r.url())) asked.push(new URL(r.url()).pathname); });
  await page.route("**/data/feeds/*.json", async (route) => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    await (name === "catalogue.json" ? route.fulfill({ json: CATALOGUE }) : route.fulfill({ status: 404, body: "" }));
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

test("with the clock running, faded objects are given their ink once, not again each frame", async ({ page }) => {
  test.setTimeout(120_000);
  await serveCatalogue(page);
  await openGlobe(page);
  await openSatellites(page);
  await page.locator("#catalogue-navigation").check();
  await expect.poll(() => drawn(page, "catalogue"), { timeout: 60_000 }).toBeGreaterThan(20);
  // Five days on, every object is in its fade (full ink only within two days of its elements).
  await page.evaluate(() => window.__eoatlas!.jumpDays(5));
  await expect.poll(() => stats(page).then((s) => s.catalogue?.recoloured ?? 0)).toBeGreaterThan(20);
  await stats(page);  // the count starts again from here
  const before = await frames(page);
  // At ×1 the governor draws a few frames a second (fewer under load); each one judges the ages again.
  await expect.poll(() => frames(page), { timeout: 30_000 }).toBeGreaterThanOrEqual(before + 5);
  // A fade moves a step in about a day of clock time: over these seconds a handful at most, not every faded point
  // (over a hundred navigation satellites) each frame.
  expect((await stats(page)).catalogue!.recoloured).toBeLessThan(20);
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

test("with the clock paused, a selected object's orbit ring is drawn, and goes when the card closes", async ({ page }) => {
  test.setTimeout(120_000);
  await serveCatalogue(page);
  await openGlobe(page, "/#/?object=25544");
  await expect(card(page, "ISS (ZARYA)")).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await expect.poll(() => stats(page).then((s) => s.catalogue?.ring ?? false), { timeout: 30_000 }).toBe(true);
  await card(page, "ISS (ZARYA)").getByRole("button", { name: /close/i }).click();
  await expect(card(page, "ISS (ZARYA)")).toHaveCount(0);
  // Closing wakes the globe once: the ring is gone without the clock or the camera moving.
  await expect.poll(() => stats(page).then((s) => s.catalogue?.ring ?? true), { timeout: 30_000 }).toBe(false);
  expect(seriousProblems()).toEqual([]);
});

test("navigation's and the geostationary belt's rings are drawn from far, not near, and only for shown classes", async ({ page }) => {
  test.setTimeout(120_000);
  await serveCatalogue(page);
  await openGlobe(page);
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await openSatellites(page);
  await page.locator("#catalogue-navigation").check();
  await expect.poll(() => drawn(page, "catalogue"), { timeout: 60_000 }).toBeGreaterThan(20);
  await page.getByRole("button", { name: "Satellites", exact: true }).click();
  expect((await stats(page)).catalogue!.classRings, "near the Earth, no class rings").toBe(0);
  await page.evaluate(() => window.__eoatlas!.lookFrom(10, 20, 150_000));
  // The rings are built in Cesium's workers with the clock paused: the layer holds the globe drawing until they arrive.
  await expect.poll(() => stats(page).then((s) => s.catalogue?.classRings ?? 0), { timeout: 30_000 }).toBeGreaterThan(80);
  const navigation = (await stats(page)).catalogue!.classRings;
  await openSatellites(page);
  await page.locator("#catalogue-geostationary").check();
  await page.getByRole("button", { name: "Satellites", exact: true }).click();
  await expect.poll(() => stats(page).then((s) => s.catalogue?.classRings ?? 0), { timeout: 30_000 }).toBeGreaterThan(navigation + 300);
  await page.evaluate(() => window.__eoatlas!.lookFrom(10, 20, 20_000));
  await expect.poll(() => stats(page).then((s) => s.catalogue?.classRings ?? -1), { timeout: 30_000 }).toBe(0);
  expect(seriousProblems()).toEqual([]);
});
