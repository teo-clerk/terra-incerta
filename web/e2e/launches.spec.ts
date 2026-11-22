import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { card, HOUR_MS, isoSecond, NOW_MS, openGlobe, seriousProblems } from "./globe-helpers";

// Launches (fusion phase 4, stage 1): nothing at landing; the Events drawer fetches the launches file once from this
// site; its section lists the launches at the clock's time; a launch's card says where, when (as precisely as known)
// and its status; a link names a launch; and a file whose links are not https is refused whole.

type Launch = { id: string; name: string; net: string; window: [string, string] | null; webcast: string | null };
type File = { true_at: string; generated: string; records: Launch[] };
const file = JSON.parse(readFileSync("public/data/feeds/launches.json", "utf8")) as File;
const NROL = file.records.find((l) => l.name.includes("NROL-136"))!;
// The sample's NROL-136 flies two hours after the test's own time.
const shift = NOW_MS + 2 * HOUR_MS - Date.parse(NROL.net);
const moved = (iso: string) => isoSecond(Date.parse(iso) + shift);
const LAUNCHES: File = {
  ...file, true_at: moved(file.true_at), generated: moved(file.generated),
  records: file.records.map((l) => ({ ...l, net: moved(l.net), window: l.window ? [moved(l.window[0]), moved(l.window[1])] : null })),
};

async function serve(page: Page, body: object = LAUNCHES): Promise<string[]> {
  const asked: string[] = [];
  await page.route("**/data/feeds/launches.json", (route) => { asked.push(route.request().url()); return route.fulfill({ json: body }); });
  return asked;
}

test("the Events drawer fetches the launches once and opens a launch's card", async ({ page }) => {
  const asked = await serve(page);
  await openGlobe(page);
  expect(asked).toEqual([]);
  await page.getByRole("button", { name: "Events", exact: true }).click();
  const drawer = page.locator("#drawer");
  await expect(drawer.getByRole("heading", { name: /Launches/ })).toBeVisible();
  await expect(drawer.getByRole("status").filter({ hasText: /launches at the clock's time, of \d+ listed/ })).toBeAttached({ timeout: 30_000 });
  await drawer.getByRole("button", { name: /NROL-136/ }).click();
  const opened = card(page, NROL.name);
  await expect(opened).toBeVisible();
  await expect(opened).toContainText("Go for launch");
  await expect(opened).toContainText(/in 1 h \d+ min|in 2 h 0 min/);
  await expect(opened).toContainText("Space Launch Complex 4E");
  await expect(opened).toContainText("Launch data: The Space Devs, Launch Library 2");
  expect(page.url()).toContain(`#/?launch=${NROL.id}`);
  // Closing the drawer and opening it again asks nothing more.
  await page.getByRole("button", { name: "Events", exact: true }).click();
  await page.getByRole("button", { name: "Events", exact: true }).click();
  await expect(drawer.getByRole("heading", { name: /Launches/ })).toBeVisible();
  expect(asked).toHaveLength(1);
  expect(seriousProblems()).toEqual([]);
});

test("a link to a launch opens its card once the file has answered", async ({ page }) => {
  await serve(page);
  await openGlobe(page, `/#/?launch=${NROL.id}`);
  await expect(card(page, NROL.name)).toBeVisible({ timeout: 30_000 });
});

test("a link to a launch the file does not list opens nothing", async ({ page }) => {
  await serve(page);
  await openGlobe(page, "/#/?launch=no-such-launch");
  await expect.poll(() => page.url(), { timeout: 30_000 }).not.toContain("launch=");
});

test("a launches file with a link that is not https is refused whole, and says so", async ({ page }) => {
  const bad = { ...LAUNCHES, records: LAUNCHES.records.map((l, i) => (i === 0 ? { ...l, webcast: "javascript:alert(1)" } : l)) };
  await serve(page, bad);
  await openGlobe(page);
  await page.getByRole("button", { name: "Events", exact: true }).click();
  const drawer = page.locator("#drawer");
  await expect(drawer.getByRole("status").filter({ hasText: "The launches did not load (The launches file is not in the expected form.)" })).toBeAttached({ timeout: 30_000 });
  await expect(drawer.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("a link to a launch whose file fails says so in a card, and can try again", async ({ page }) => {
  let fail = true;
  await page.route("**/data/feeds/launches.json", (route) => (fail ? route.fulfill({ status: 503, body: "" }) : route.fulfill({ json: LAUNCHES })));
  await openGlobe(page, `/#/?launch=${NROL.id}`);
  const unavailable = card(page, "Not shown");
  await expect(unavailable).toBeVisible({ timeout: 30_000 });
  await expect(unavailable).toContainText("The launches file answered 503.");
  fail = false;
  await unavailable.getByRole("button", { name: "Try again" }).click();
  await expect(card(page, NROL.name)).toBeVisible({ timeout: 30_000 });
});
