import { expect, test, type Page } from "@playwright/test";

const ABOUT = /\/assets\/About-[^/]+\.js$/;
const GLOBE = /\/assets\/GlobeView-[^/]+\.js$/;

/** Counts the page's own loads, the first one included. */
function countLoads(page: Page) {
  const seen = { loads: 0 };
  page.on("request", (r) => { if (r.isNavigationRequest() && r.frame() === page.mainFrame()) seen.loads += 1; });
  return seen;
}

test("the globe's code lost on its way: the page reloads by itself and the globe comes, with no error shown", async ({ page }) => {
  const seen = countLoads(page);
  // Lost for the whole of the first load: the browser asks twice, for its early copy and for the import itself.
  await page.route(GLOBE, (route) => (seen.loads === 1 ? route.abort("connectionreset") : route.continue()));
  await page.goto("/#/");
  await expect(page.locator(".cesium-widget canvas")).toBeVisible();
  await expect(page.locator(".error-box")).toHaveCount(0);
  expect(seen.loads).toBe(2);
});

test("code that a deploy renamed answers 404: one reload, then the error, and Try again reloads the whole page", async ({ page }) => {
  let gone = true;
  await page.route(ABOUT, (route) => (gone ? route.fulfill({ status: 404, body: "" }) : route.continue()));
  const seen = countLoads(page);
  await page.goto("/#/about");
  const error = page.getByRole("alert");
  await expect(error).toContainText("This page stopped");
  // No loop: nothing reloads while the error stands.
  await page.waitForTimeout(1500);
  expect(seen.loads).toBe(2);

  await error.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => seen.loads).toBe(3);
  await expect(error).toContainText("This page stopped");
  gone = false;
  await error.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("main h1, main h2").first()).toBeVisible();
  await expect(error).toHaveCount(0);
  expect(seen.loads).toBe(4);
});

test("with the connection gone the page says so instead of giving way to the browser's error", async ({ page, context }) => {
  const seen = countLoads(page);
  await page.goto("/#/about");
  await expect(page.locator("main h1, main h2").first()).toBeVisible();
  await context.setOffline(true);
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "The Lab" }).click();
  await expect(page.getByRole("alert")).toContainText("This page stopped");
  expect(seen.loads).toBe(1);
  await context.setOffline(false);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("button", { name: "Search with noise" })).toBeVisible();
});
