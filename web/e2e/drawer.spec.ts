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

// The Events, Satellites and Places lists became chunks of their own too (phase 7, stage 0).
const LISTS = [
  { tab: "Events", part: "The events" },
  { tab: "Satellites", part: "The satellites" },
  { tab: "Places", part: "The places" },
] as const;

test("a drawer list that fails to load says so in its drawer, and the other drawers still open", async ({ page }) => {
  await page.route(/\/assets\/(EventList|SatelliteList|PlaceFinder)-[^/]+\.js$/, (route) => route.abort("internetdisconnected"));
  await openGlobe(page);
  for (const { tab, part } of LISTS) {
    await page.getByRole("button", { name: tab, exact: true }).click();
    const alert = page.locator("#drawer").getByRole("alert");
    await expect(alert).toContainText(`${part} could not be shown`);
    await expect(alert).toContainText("reloading the page fetches them afresh");
  }
  // The Layers drawer, its own chunk, is untouched.
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await expect(page.locator("#drawer").getByLabel("Wind at 10 m", { exact: true })).toBeVisible({ timeout: 20_000 });
});

test("a slow drawer list says it is loading, then shows; pointing at a tab already fetches it", async ({ page }) => {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/assets\/EventList-[^/]+\.js$/, async (route) => { await held; await route.continue(); });
  await openGlobe(page);
  // Pointing at the tab asks for the list before any press.
  const asked = page.waitForRequest(/\/assets\/PlaceFinder-[^/]+\.js$/);
  await page.getByRole("button", { name: "Places", exact: true }).hover();
  await asked;

  await page.getByRole("button", { name: "Events", exact: true }).click();
  const drawer = page.locator("#drawer");
  await expect(drawer).toHaveAccessibleName("Events");
  await expect(drawer.getByText("Loading the events…")).toBeVisible();
  release();
  await expect(drawer.getByText("Loading the events…")).toHaveCount(0);
  await expect(drawer.locator(".drawer-h").first()).toBeVisible();
  await expect(drawer.getByRole("alert")).toHaveCount(0);
});
