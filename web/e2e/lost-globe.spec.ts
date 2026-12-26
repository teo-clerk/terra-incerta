import { expect, test, type Page } from "@playwright/test";
import { openGlobe } from "./globe-helpers";

type Held = Window & { loser?: WEBGL_lose_context; restored?: boolean };

/** The context taken back as a GPU reset takes it: the browser's own extension, not a made-up event. */
const loseContext = (page: Page) => page.locator(".cesium-widget canvas").evaluate((canvas: HTMLCanvasElement) => {
  const held = window as Held;
  canvas.addEventListener("webglcontextrestored", () => { held.restored = true; });
  held.loser = canvas.getContext("webgl2")!.getExtension("WEBGL_lose_context")!;
  held.loser.loseContext();
});

// No picture is needed from any other host; the feeds' fixtures, set up after this, come first.
test.beforeEach(({ page }) => page.route(/^https:/, (route) => route.abort()));

test("a lost graphics context: the page says so in its own words, the lists still open, and reloading draws the globe", async ({ page }) => {
  await openGlobe(page);
  const notice = page.getByRole("alert").filter({ hasText: "The globe has stopped" });
  await expect(notice).toHaveCount(0);

  await loseContext(page);
  await expect(notice).toContainText("the browser lost the graphics context");
  // Neither Cesium's developer's panel nor the lost canvas, which paints white.
  await expect(page.locator(".cesium-widget-errorPanel")).toBeHidden();
  await expect(page.locator(".cesium-widget canvas")).toBeHidden();
  // The focus is left where it was, and one Tab from the globe reaches the way out.
  const reload = notice.getByRole("button", { name: "Reload the page" });
  await expect(reload).not.toBeFocused();
  await page.getByRole("application").focus();
  await page.keyboard.press("Tab");
  await expect(reload).toBeFocused();
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await expect(page.getByRole("region", { name: "Layers" })).toBeVisible();

  // A restored context comes back empty and Cesium sends it nothing again, so the notice stays.
  await page.evaluate(() => (window as Held).loser!.restoreContext());
  await expect.poll(() => page.evaluate(() => (window as Held).restored)).toBe(true);
  await expect(notice).toBeVisible();

  await reload.press("Enter");
  await expect(page.locator(".cesium-widget canvas")).toBeVisible();
  await expect(notice).toHaveCount(0);
});

/** Waits until the words' four corners, as far as the box shows them, and the button are what a finger there would meet. */
async function unobstructed(page: Page, sizes: { width: number; height: number }[]) {
  for (const size of sizes) {
    await page.setViewportSize(size);
    await expect.poll(() => page.locator(".lost-globe").evaluate((box) => {
      const meets = ([x, y]: number[]) => box.contains(document.elementFromPoint(x, y));
      // A short window scrolls the box: the words are probed at its top, the button where the keyboard would bring it.
      box.scrollTop = 0;
      const frame = box.getBoundingClientRect(), text = box.querySelector("p")!.getBoundingClientRect();
      const left = text.left + 4, right = Math.min(text.right, frame.right) - 4;
      const top = text.top + 4, bottom = Math.min(text.bottom, frame.bottom) - 4;
      const words = [[left, top], [right, top], [left, bottom], [right, bottom]].every(meets);
      const button = box.querySelector("button")!;
      button.scrollIntoView({ block: "nearest" });
      const at = button.getBoundingClientRect();
      return words && meets([at.left + at.width / 2, at.top + at.height / 2]);
    }), `${size.width}x${size.height}`).toBe(true);
  }
}

const PHONES = [{ width: 390, height: 844 }, { width: 360, height: 640 }, { width: 844, height: 390 }, { width: 667, height: 375 }];
/** A split screen, and a page zoomed to 400 %. */
const SHORT = [{ width: 360, height: 340 }, { width: 320, height: 256 }];

test("on a phone either way up, or in a very short window, nothing lies over the notice's words or its button", async ({ page }) => {
  await openGlobe(page);
  await loseContext(page);
  await unobstructed(page, [...PHONES, ...SHORT]);
});

test("in console mode the readouts and the look's pill give way to the notice", async ({ page }) => {
  await openGlobe(page);
  await page.getByRole("button", { name: "Console", exact: true }).click();
  await expect(page.locator(".console-hud")).toBeVisible();
  await page.getByRole("application").press("1");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await expect(page.locator(".look-pill")).toBeVisible();

  await loseContext(page);
  await expect(page.locator(".lost-globe")).toBeVisible();
  await expect(page.locator(".look-pill")).toHaveCount(0);
  await expect(page.locator(".console-hud")).toHaveCount(0);
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await expect(page.locator("#drawer")).toHaveCount(0);
  await unobstructed(page, PHONES);
});

test("the guided tour gives way without counting as taken: the reloaded page offers it again", async ({ page }) => {
  await openGlobe(page, "/#/", { firstRun: true, tutorial: true });
  await expect(page.locator(".tutorial")).toBeVisible();
  await loseContext(page);
  await expect(page.locator(".lost-globe")).toBeVisible();
  await expect(page.locator(".tutorial")).toHaveCount(0);
  await unobstructed(page, PHONES);
  await page.getByRole("button", { name: "Reload the page" }).click();
  await expect(page.locator(".tutorial")).toBeVisible();
});

test("a story playing and the wind drawn leave the view too, and reloading brings the story back", async ({ page }) => {
  await openGlobe(page);
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await page.locator("#drawer").getByLabel("Wind at 10 m").check();
  await expect(page.locator("canvas.wind-canvas")).toBeVisible();
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await expect(page.locator("#drawer")).toHaveCount(0);
  await page.goto("/#/?story=satellite:60989");
  await expect(page.locator(".story-panel")).toBeVisible();

  await loseContext(page);
  await expect(page.locator(".lost-globe")).toBeVisible();
  await expect(page.locator(".story-slot")).toHaveCount(0);
  await expect(page.locator("canvas.wind-canvas")).toBeHidden();
  await unobstructed(page, PHONES);
  await page.getByRole("button", { name: "Reload the page" }).click();
  await expect(page.locator(".story-panel")).toBeVisible();
});
