import { expect, test } from "@playwright/test";
import { openGlobe } from "./globe-helpers";

// The Layers drawer's rows are their own chunk, loaded when the drawer first opens (phase 5, stage 4 prep). A chunk
// that fails to arrive (offline, or a deploy that renamed it) leaves the drawer saying so and offering to reload the
// page; the globe and the rest of the page carry on.

test("a Layers drawer whose rows fail to load says so in the drawer, and offers to reload the page", async ({ page }) => {
  let refuse = true;
  await page.route(/\/assets\/LayersDrawer-[^/]+\.js$/, (route) => (refuse ? route.abort("internetdisconnected") : route.continue()));
  await openGlobe(page);
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  const drawer = page.locator("#drawer");
  await expect(drawer.getByRole("alert")).toContainText("The layers could not be shown");
  // The page still works: the globe is there, and another tab opens.
  await expect(page.getByRole("combobox", { name: "Search a place" })).toBeVisible();
  await expect(page.locator(".cesium-widget canvas")).toBeVisible();

  // The browser keeps a chunk's failure (and a deploy may have renamed it), so the drawer offers a reload.
  await expect(drawer.getByRole("alert")).toContainText("reloading the page fetches them afresh");
  refuse = false;
  await drawer.getByRole("button", { name: "Reload the page" }).click();
  await expect(page.getByRole("combobox", { name: "Search a place" })).toBeVisible();
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await expect(page.locator("#drawer").getByLabel("Wind at 10 m", { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("#drawer").getByRole("alert")).toHaveCount(0);
});

test("a watching section whose body fails to load says so in the card, and the card carries on", async ({ page }) => {
  await page.route(/\/assets\/WatchingBody-[^/]+\.js$/, (route) => route.abort("internetdisconnected"));
  await page.route("**/data/feeds/*.json", (route) => route.fulfill({ json: {} }));
  await openGlobe(page, "/#/?lat=41.9&lon=12.5&name=Rome");
  const opened = page.getByRole("complementary");
  await expect(opened).toBeVisible({ timeout: 60_000 });
  await opened.getByText("What is watching this place?").click();
  await expect(opened.getByRole("alert")).toContainText("This section could not be shown");
  await expect(opened.getByRole("alert")).toContainText("reloading the page fetches it afresh");
  await expect(opened.getByRole("button", { name: "Reload the page" })).toBeVisible();
  await expect(opened.getByText("Rome", { exact: true }).first()).toBeVisible();
});
