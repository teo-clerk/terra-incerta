// The guided tour of the page: it meets a first visit by itself, rings the real control each step is about, holds
// nothing back, ends for good however it ends, leads to the welcome's doors, and starts again from About.

import { expect, test, type Locator, type Page } from "@playwright/test";
import { card, openGlobe, searchFor, seriousProblems } from "./globe-helpers";

const tour = (page: Page) => page.getByRole("dialog", { name: "Guided tour" });
const welcome = (page: Page) => page.getByRole("region", { name: "Start here" });
const next = (page: Page) => tour(page).getByRole("button", { name: "Next" });
const seen = (page: Page) => page.evaluate(() => [localStorage.getItem("eoatlas.tutorial-seen"), localStorage.getItem("eoatlas.first-run-seen")]);

type Rect = { x: number; y: number; width: number; height: number };
const overlap = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x))
  * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
/** The layer whose picture is on view at landing changes with the night, so the row is found by the ring on it. */
const TITLES = ["Turn the globe", "Choose what you see", "How sure, and from where", "Find a place", "Meet the satellites"];
const targets = (page: Page): (Locator | null)[] => [null, page.locator('.hud-tab[data-tab="layers"]'), page.locator("#drawer .layer-card"),
  page.locator(".search-field"), page.locator('.hud-tab[data-tab="satellites"]')];

/** Whether the ring stands round one of ``targets``, three pixels out. */
async function ringed(page: Page, target: Locator): Promise<boolean> {
  const ring = await page.locator(".tutorial-ring").boundingBox();
  if (!ring) return false;
  const boxes = await target.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }));
  return boxes.some((b) => Math.abs(b.x - 3 - ring.x) < 1.5 && Math.abs(b.y - 3 - ring.y) < 1.5 && Math.abs(b.width + 6 - ring.width) < 1.5 && Math.abs(b.height + 6 - ring.height) < 1.5);
}

test("a first visit is met by the tour, which walks the real controls, back as well as on", async ({ page }) => {
  await openGlobe(page, "/#/", { firstRun: true, tutorial: true });
  await expect(tour(page)).toBeFocused();
  await expect(tour(page)).toContainText("Time runs 60 times faster than life");
  await expect(welcome(page)).toHaveCount(0);
  for (const [i, target] of targets(page).entries()) {
    await expect(tour(page)).toContainText(`Step ${i + 1} of 5`);
    await expect(tour(page).getByRole("heading", { name: TITLES[i] })).toBeVisible();
    if (target) await expect.poll(() => ringed(page, target), TITLES[i]).toBe(true);
    else await expect(page.locator(".tutorial-ring.ring-globe")).toBeVisible();
    await expect(page.locator("#drawer")).toHaveCount(i === 2 ? 1 : 0);
    if (i < 4) await next(page).click();
  }
  await tour(page).getByRole("button", { name: "Back" }).click();
  await expect(tour(page)).toContainText("Step 4 of 5");
  expect(await seen(page)).toEqual([null, null]);
  expect(seriousProblems()).toEqual([]);
});

test("finishing leads to the welcome's doors, and the tour is not repeated", async ({ page }) => {
  await openGlobe(page, "/#/", { firstRun: true, tutorial: true });
  for (let i = 0; i < 4; i++) await next(page).click();
  await tour(page).getByRole("button", { name: "Finish" }).click();
  await expect(tour(page)).toHaveCount(0);
  await expect(page.locator(".tutorial-ring")).toHaveCount(0);
  await expect(welcome(page)).toBeFocused();
  expect(await seen(page)).toEqual(["1", null]);
  // The doors are still to be chosen from; the tour is not repeated.
  await page.reload();
  await expect(welcome(page)).toBeVisible();
  await expect(tour(page)).toHaveCount(0);
  expect(seriousProblems()).toEqual([]);
});

test("Skip goes straight to the globe, and a reload brings back neither the tour nor the welcome", async ({ page }) => {
  await openGlobe(page, "/#/", { firstRun: true, tutorial: true });
  await next(page).click();
  await next(page).click();
  await expect(page.locator("#drawer .layer-card").first()).toBeVisible();
  await tour(page).getByRole("button", { name: "Skip" }).click();
  await expect(tour(page)).toHaveCount(0);
  await expect(page.locator("#drawer")).toHaveCount(0);
  await expect(welcome(page)).toHaveCount(0);
  await expect(page.locator(".globe")).toBeFocused();
  expect(await seen(page)).toEqual(["1", "1"]);
  await page.reload();
  await expect(page.getByRole("region", { name: "Today's story" })).toBeVisible();
  await expect(tour(page)).toHaveCount(0);
  await expect(welcome(page)).toHaveCount(0);
});

test("Escape ends it, and Try it puts the visitor in the search, whose place ends it quietly", async ({ page }) => {
  await openGlobe(page, "/#/?tutorial=1");
  await expect(tour(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tour(page)).toHaveCount(0);

  await page.evaluate(() => { location.hash = "#/?tutorial=1"; });
  for (let i = 0; i < 3; i++) await next(page).click();
  const box = page.getByRole("combobox", { name: "Search a place" });
  await expect(box).not.toBeFocused();
  await tour(page).getByRole("button", { name: "Try it" }).click();
  await expect(box).toBeFocused();
  await searchFor(page, "Naples");
  await expect(card(page, /Naples/)).toBeVisible();
  await expect(tour(page)).toHaveCount(0);
  // Closing the card does not bring it back.
  await page.keyboard.press("Escape");
  await expect(card(page, /Naples/)).toHaveCount(0);
  await expect(tour(page)).toHaveCount(0);
  expect(seriousProblems()).toEqual([]);
});

test("the globe stays in the visitor's hands: a place touched during the tour opens, and that is remembered", async ({ page }) => {
  await openGlobe(page, "/#/", { firstRun: true, tutorial: true });
  await expect(page.locator(".tutorial-ring.ring-globe")).toBeVisible();
  await page.mouse.click(720, 520);
  await expect(page.locator(".card")).toBeVisible();
  await expect(tour(page)).toHaveCount(0);
  expect(await seen(page)).toEqual(["1", "1"]);
});

test("a list the visitor opens during the tour is theirs: Next leaves it, Escape closes it first, and the card draws in over it on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await openGlobe(page, "/#/?tutorial=1");
  const height = () => page.evaluate(() => window.__eoatlas!.cameraHeightKm());
  await expect(tour(page)).toBeFocused();
  const far = await height();
  await page.keyboard.press("+");
  await expect.poll(height).toBeLessThan(far);
  for (let i = 0; i < 3; i++) await next(page).click();
  await page.getByRole("button", { name: "Satellites", exact: true }).click();
  await expect(page.locator("#drawer .sat-row").first()).toBeVisible();
  await expect.poll(async () => (await tour(page).boundingBox())!.height).toBeLessThanOrEqual(109);
  await next(page).click();
  await expect(tour(page)).toContainText("Step 5 of 5");
  await expect(page.locator("#drawer .sat-row").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#drawer")).toHaveCount(0);
  await expect(tour(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tour(page)).toHaveCount(0);
});

test("About starts it again for a returning visitor, once, and it closes without the welcome", async ({ page }) => {
  await openGlobe(page);
  await expect(tour(page)).toHaveCount(0);
  await page.getByRole("link", { name: "About" }).click();
  await expect(page.getByText(/that the guided tour has ended/)).toBeVisible();
  await page.getByRole("link", { name: "Replay the guided tour" }).click();
  await expect(tour(page)).toContainText("Step 1 of 5");
  await expect.poll(() => page.evaluate(() => location.hash)).toBe("#/");
  for (let i = 0; i < 4; i++) await next(page).click();
  await tour(page).getByRole("button", { name: "Finish" }).click();
  await expect(tour(page)).toHaveCount(0);
  await expect(welcome(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("region", { name: "Today's story" })).toBeVisible();
  await expect(tour(page)).toHaveCount(0);
});

test("a first visit that came by a card's link is shown the card, not the tour", async ({ page }) => {
  await openGlobe(page, "/#/?sat=60989", { firstRun: true, tutorial: true });
  await expect(card(page, "Sentinel-2C")).toBeVisible();
  await expect(tour(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(card(page, "Sentinel-2C")).toHaveCount(0);
  await expect(tour(page)).toHaveCount(0);
});

test("when the tour's own code does not arrive, the welcome stands in its place", async ({ page }) => {
  await page.route(/\/assets\/Tutorial-[^/]+\.js$/, (route) => route.abort("connectionreset"));
  await openGlobe(page, "/#/", { firstRun: true, tutorial: true });
  await expect(welcome(page)).toBeVisible();
  await expect(page.locator(".error-box")).toHaveCount(0);
  expect(await seen(page)).toEqual([null, null]);
});

test("the ring lands on a phone's row though the sheet is still rising when the row appears", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await openGlobe(page, "/#/", { firstRun: true, tutorial: true });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  // Held at its first frame, the sheet is drawn 24 px below where it will rest: the ring is already at rest.
  const held = await page.addStyleTag({ content: ".drawer { animation-play-state: paused !important; }" });
  await next(page).click();
  await next(page).click();
  const row = page.locator("#drawer .layer-card", { has: page.locator("input:checked") });
  await expect.poll(async () => {
    const ring = await page.locator(".tutorial-ring.ring-evidence").boundingBox();
    const tops = await row.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().y));
    return ring !== null && tops.some((y) => Math.abs(y - 24 - 3 - ring.y) < 1.5);
  }).toBe(true);
  await held.evaluate((style) => (style as Element).remove());
  await expect.poll(() => ringed(page, page.locator("#drawer .layer-card"))).toBe(true);
  // The row scrolls and the ring goes with it, but the card holds still.
  const before = (await tour(page).boundingBox())!;
  await page.locator("#drawer").evaluate((d) => { d.scrollTop -= 60; });
  await expect.poll(() => ringed(page, page.locator("#drawer .layer-card"))).toBe(true);
  const after = (await tour(page).boundingBox())!;
  expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.height - before.height)).toBeLessThanOrEqual(1);
});

for (const size of [{ width: 390, height: 664 }, { width: 360, height: 600 }, { width: 320, height: 480 }, { width: 780, height: 360 }, { width: 320, height: 256 }]) {
  test(`every step fits a ${size.width} × ${size.height} window, clear of what it points at and of the tabs`, async ({ page }) => {
    await page.setViewportSize(size);
    await openGlobe(page, "/#/", { firstRun: true, tutorial: true });
    for (const [i, target] of targets(page).entries()) {
      await expect(tour(page)).toContainText(`Step ${i + 1} of 5`);
      // A short window has no room for a whole row and the card: the ring stands on the row's title line.
      const parts = i === 2 ? page.locator("#drawer .layer-card, #drawer .layer-title") : target;
      // At 400 % zoom (320 × 256) the sheet itself is too short for both, so there the card may cover the row's line.
      const cramped = i === 2 && size.height < 300;
      if (parts && !cramped) await expect.poll(() => ringed(page, parts), TITLES[i]).toBe(true);
      const box = (await tour(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width);
      expect(box.y + box.height).toBeLessThanOrEqual(size.height);
      for (const part of [".search-field", ".hud-tabs", ".topbar"]) expect(overlap(box, (await page.locator(part).boundingBox())!), `${TITLES[i]} over ${part}`).toBe(0);
      if (target && !cramped) expect(overlap(box, (await page.locator(".tutorial-ring").boundingBox())!), `${TITLES[i]} over its ring`).toBe(0);
      for (const name of ["Skip", i < 4 ? "Next" : "Finish"]) {
        const button = tour(page).getByRole("button", { name });
        await expect(button).toBeInViewport({ ratio: 1 });
        const b = (await button.boundingBox())!;
        expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
      }
      if (i < 4) await next(page).click();
    }
  });
}
