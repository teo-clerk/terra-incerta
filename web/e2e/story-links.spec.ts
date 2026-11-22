import { expect, test, type Page } from "@playwright/test";
import { card, openGlobe, seriousProblems } from "./globe-helpers";

// A story in the address (fusion phase 6, stage 5): a link plays its story once what it is told from has loaded; while
// a story plays the address names it, and when it ends the address is the page's own again; a link whose subject is
// gone says so; anything malformed is ignored.

const story = (page: Page) => page.evaluate(() => window.__eoatlas!.story());
const hash = (page: Page) => page.evaluate(() => window.location.hash);

test("a storm's story plays from its link, the address names it while it plays, and is the page's again after", async ({ page }) => {
  await openGlobe(page, "/#/?story=storm:eonet-EONET_9001");
  const p = page.getByRole("region", { name: "Story: Typhoon Testa" });
  await expect(p).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => (await story(page))?.phase, { timeout: 30_000 }).toMatch(/ready|refused/);
  expect(await hash(page)).toBe("#/?story=storm:eonet-EONET_9001");
  // The invitation is not offered over a linked story.
  await expect(page.getByRole("region", { name: "Today's story" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(p).toBeHidden();
  await expect.poll(() => hash(page)).toBe("#/");
  expect(seriousProblems()).toEqual([]);
});

test("a satellite's story plays from its link", async ({ page }) => {
  await openGlobe(page, "/#/?story=satellite:60989");
  await expect(page.getByRole("region", { name: "Story: Sentinel-2C" })).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => (await story(page))?.phase, { timeout: 30_000 }).toBe("ready");
  expect((await story(page))!.chapters[0]).toBe("One orbit");
  expect(await hash(page)).toBe("#/?story=satellite:60989");
});

test("a link whose subject is gone says so, clears the address, and the words go when closed", async ({ page }) => {
  await openGlobe(page, "/#/?story=wildfire:eonet-EONET_9999");
  const gone = page.getByRole("region", { name: "Story from a link" });
  await expect(gone).toContainText("This link's story can't be told: NASA's event tracker no longer lists the wildfire it was about (EONET_9999).", { timeout: 30_000 });
  await expect.poll(() => hash(page)).toBe("#/");
  await gone.getByRole("button", { name: "Close" }).click();
  await expect(gone).toHaveCount(0);
  // With the words gone, today's story is offered again.
  await expect(page.getByRole("region", { name: "Today's story" })).toBeVisible();
  expect(await story(page)).toBeNull();
});

test("a satellite this page cannot ride says so; a malformed story link is ignored", async ({ page }) => {
  await openGlobe(page, "/#/?story=satellite:39634");
  await expect(page.getByRole("region", { name: "Story from a link" })).toContainText("Sentinel-1A is not imaging, or its orbit data is too old", { timeout: 30_000 });
  await page.goto("/#/?story=quake:usgs-us9test1");
  await page.reload();
  await expect(page.getByRole("region", { name: "Today's story" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("region", { name: "Story from a link" })).toHaveCount(0);
  expect(await story(page)).toBeNull();
});

test("a card link still opens its card; the story link is only the story's", async ({ page }) => {
  await openGlobe(page, "/#/?sat=60989");
  await expect(card(page, "Sentinel-2C")).toBeVisible({ timeout: 30_000 });
  expect(await hash(page)).toBe("#/?sat=60989");
  await card(page, "Sentinel-2C").getByRole("button", { name: "Ride one orbit" }).click();
  await expect.poll(() => hash(page)).toBe("#/?story=satellite:60989");
});

test("a story link pasted over an open card wins: the card closes and the story plays", async ({ page }) => {
  await openGlobe(page, "/#/?sat=60989");
  await expect(card(page, "Sentinel-2C")).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => { window.location.hash = "#/?story=storm:eonet-EONET_9001"; });
  const p = page.getByRole("region", { name: "Story: Typhoon Testa" });
  await expect(p).toBeVisible({ timeout: 30_000 });
  await expect(card(page, "Sentinel-2C")).toHaveCount(0);
  await page.waitForTimeout(500);
  await expect(p).toBeVisible();
  expect(await hash(page)).toBe("#/?story=storm:eonet-EONET_9001");
});

test("a gone link pasted during a story ends that story and says why, which Escape then dismisses", async ({ page }) => {
  await openGlobe(page, "/#/?story=satellite:60989");
  await expect(page.getByRole("region", { name: "Story: Sentinel-2C" })).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => { window.location.hash = "#/?story=storm:eonet-EONET_9999"; });
  const gone = page.getByRole("region", { name: "Story from a link" });
  await expect(gone).toContainText("no longer lists the storm it was about (EONET_9999)", { timeout: 30_000 });
  await expect(page.getByRole("region", { name: "Story: Sentinel-2C" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(gone).toHaveCount(0);
});

test("while NASA's events have not answered, a wildfire link says it is waiting", async ({ page }) => {
  await openGlobe(page, "/#/?story=wildfire:eonet-EONET_9002", { recentDown: true });
  await expect(page.getByRole("region", { name: "Story from a link" })).toContainText("This link's story waits for NASA's event tracker", { timeout: 30_000 });
  expect(await hash(page)).toBe("#/?story=wildfire:eonet-EONET_9002");
});

