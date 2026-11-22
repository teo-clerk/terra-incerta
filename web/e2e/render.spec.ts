import { expect, test, type Page } from "@playwright/test";
import { openGlobe, seriousProblems } from "./globe-helpers";

// The globe draws only when something changes (renderGovernor.ts, phase 2 of the fusion). A running clock draws every
// frame, so these tests pause it: then an untouched globe stops drawing, and each kind of change draws it again with
// the camera left alone. A change that drew nothing would leave the old picture on screen.

const drawn = (page: Page) => page.evaluate(() => window.__eoatlas!.frameStats().drawn);

/** Waits until no frame is drawn for 1.5 s (tiles still arriving keep it drawing until they are in). */
async function quiet(page: Page) {
  let last = -1;
  await expect.poll(async () => {
    const now = await drawn(page);
    const still = now === last;
    last = now;
    return still;
  }, { intervals: [1500], timeout: 90_000 }).toBe(true);
}

/** From a quiet globe, ``act`` must draw frames: more than one, since a label's letters land two frames late. */
async function drawsAfter(page: Page, what: string, act: () => Promise<void>) {
  await quiet(page);
  const before = await drawn(page);
  await act();
  await expect.poll(() => drawn(page), { message: what, timeout: 20_000 }).toBeGreaterThan(before + 1);
}

test("a paused, untouched globe stops drawing, and each change draws it again", async ({ page }) => {
  test.setTimeout(240_000);
  await openGlobe(page);
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await quiet(page);

  await drawsAfter(page, "the Satellites tab", () => page.getByRole("button", { name: "Satellites", exact: true }).click());
  await drawsAfter(page, "the Layers tab", () => page.getByRole("button", { name: "Layers", exact: true }).click());
  const drawer = page.locator("#drawer");
  await drawsAfter(page, "a layer switched on", () => drawer.getByLabel(/^Sea surface temperature/).check());
  await drawsAfter(page, "its opacity", async () => {
    const card = drawer.locator(".layer-card", { has: page.getByLabel(/^Sea surface temperature/) });
    await card.getByText("What it is, and how sure").click();
    await quiet(page);
    await card.getByRole("slider").press("ArrowLeft");
  });
  await drawsAfter(page, "the sky", () => drawer.getByLabel("Stars and the Milky Way").check());
  await drawsAfter(page, "a look", async () => {
    await page.getByRole("button", { name: "Console", exact: true }).click();
    await quiet(page);
    await page.getByRole("application").focus();
    await quiet(page);
    await page.keyboard.press("4");
  });
  // Under reduced motion the look stands still, so the globe goes quiet again.
  await quiet(page);
  expect(seriousProblems()).toEqual([]);
});

test("a look whose grain moves keeps the globe drawing, untouched, until it is turned off", async ({ page }) => {
  test.setTimeout(180_000);
  await openGlobe(page);
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await page.getByRole("button", { name: "Console", exact: true }).click();
  await page.getByRole("application").focus();
  // Tiles still arriving would keep it drawing on their own: start from a quiet globe.
  await quiet(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const atKey = await drawn(page);
  await page.keyboard.press("2");
  await expect(page.locator(".look-plate")).toContainText("night-vision");
  // The key and the plate each wake the globe for a tail of at least 1 s and six frames (renderHolds.ts), and a
  // software renderer under load can take seconds over those. Count past the tail; then the look must keep drawing.
  await expect.poll(() => drawn(page), { timeout: 60_000 }).toBeGreaterThan(atKey + 10);
  await page.waitForTimeout(1500);
  const before = await drawn(page);
  await expect.poll(() => drawn(page), { timeout: 30_000 }).toBeGreaterThan(before + 2);
  await page.keyboard.press("0");
  await quiet(page);
});
