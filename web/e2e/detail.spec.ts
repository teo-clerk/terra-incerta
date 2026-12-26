// The close-up detail (Esri World Imagery): asked only once the camera is close, credited on screen only while its
// pictures are drawn, and on a phone the credit stays clear of the sheet. Esri is answered here with made-up pictures.

import { expect, type Page, test } from "@playwright/test";
import { card, CORS, openGlobe, searchFor, seriousProblems } from "./globe-helpers";

const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
/** Of another size than ``PIXEL``, so it is not taken for the no-data picture. */
const TILE = Buffer.concat([PIXEL, Buffer.alloc(16)]);
const NO_DATA_TILE = "/tile/19/0/0";

async function answerEsri(page: Page): Promise<string[]> {
  const asked: string[] = [];
  await page.route("https://server.arcgisonline.com/**", (route) => {
    const url = route.request().url();
    asked.push(url);
    return route.fulfill({ body: url.endsWith(NO_DATA_TILE) ? PIXEL : TILE, contentType: "image/png", headers: CORS });
  });
  return asked;
}

const lookFrom = (page: Page, heightKm: number) => page.evaluate((km) => window.__eoatlas!.lookFrom(2.17, 41.39, km), heightKm);
const credit = (page: Page) => page.locator(".credits").getByText(/Powered by Esri/);

test("Esri is asked only once the camera is close, and credited only while its pictures are drawn", async ({ page }) => {
  const asked = await answerEsri(page);
  await openGlobe(page);
  await page.waitForLoadState("networkidle");
  await lookFrom(page, 40);
  // The plate changing shows the new height has been taken in; then a frame, and nothing left to load.
  await expect(page.locator(".now-showing").first()).toHaveAttribute("aria-label", /Sentinel-2/);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.tilesLoaded()), { timeout: 30_000 }).toBe(true);
  expect(asked, "nothing asked of Esri from far up").toEqual([]);
  await expect(credit(page)).toBeHidden();

  await lookFrom(page, 2);
  await expect(credit(page)).toBeVisible();
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  await expect(page.locator(".now-showing").first()).toHaveAttribute("aria-label", /Close-up detail/);
  expect(asked.filter((url) => url.includes("token")), "a site built without a key sends none").toEqual([]);

  await lookFrom(page, 500);
  await expect(credit(page)).toBeHidden();
  expect(seriousProblems()).toEqual([]);
});

/** Whether the credit ends above the sheet's top edge, so none of it is under it. Both are measured in one go, once
 * nothing is still on its way: under reduced motion every change still takes a frame (styles/base.css), and in that
 * frame the credit is where the last sheet left it. */
const creditAbove = (page: Page, sheet: ".card" | ".drawer") => page.evaluate(async (selector) => {
  await Promise.allSettled(document.getAnimations()
    .filter((a) => a.timeline === document.timeline && a.playState === "running" && a.effect?.getComputedTiming().endTime !== Infinity)
    .map((a) => a.finished));
  const credits = document.querySelector(".credits");
  const line = credits?.getBoundingClientRect();
  const top = document.querySelector(selector)?.getBoundingClientRect();
  if (!credits || !line || !top || !line.height || !top.height || line.bottom > top.top) return false;
  // A box says nothing of a hidden line, or of one drawn over: what is hit at its middle does.
  return credits.contains(document.elementFromPoint(line.x + line.width / 2, line.y + line.height / 2));
}, sheet);

test("on a phone the credit is shown with the close-up, above the sheet on view", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 839 });
  await answerEsri(page);
  await openGlobe(page);
  await expect(page.locator(".credits")).toBeHidden();
  await lookFrom(page, 2);
  await expect(credit(page)).toBeVisible();

  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await expect.poll(() => creditAbove(page, ".drawer")).toBe(true);
});

test("on a phone the credit stays above a card a drawer was closed over", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 839 });
  await answerEsri(page);
  await openGlobe(page);
  await searchFor(page, "Barcelona");
  const sheet = card(page, /Barcelona/);
  await expect(sheet).toBeVisible();
  await lookFrom(page, 2);
  await expect(credit(page)).toBeVisible();
  await expect.poll(() => creditAbove(page, ".card")).toBe(true);

  const tab = page.getByRole("button", { name: "Layers", exact: true });
  await tab.click();
  await expect(page.locator(".drawer")).toBeVisible();
  await tab.click();
  await expect(page.locator(".globe-wrap")).not.toHaveClass(/has-drawer/);
  await expect(sheet).toBeVisible();
  await expect.poll(() => creditAbove(page, ".card")).toBe(true);
});
