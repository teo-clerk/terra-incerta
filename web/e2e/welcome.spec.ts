// A first visit, once its guided tour is done (tutorial.spec.ts): the welcome that stands before any feed has answered, its three doors, the point card that answers
// first, and, on a phone, a touched place that stays in sight above its card.

import { expect, test, type Page } from "@playwright/test";
import { card, openGlobe, seriousProblems, tourTaken } from "./globe-helpers";

const welcome = (page: Page) => page.getByRole("region", { name: "Start here" });
const story = (page: Page) => page.getByRole("region", { name: "Today's story" });
const PHONE = { width: 390, height: 780 };

test("the welcome waits for no feed, and its event door opens the day's event once it is known", async ({ page }) => {
  await openGlobe(page, "/#/", { firstRun: true });
  await expect(welcome(page)).toContainText("Each dot is a satellite");
  await expect(welcome(page)).toContainText("Time runs 60 times faster than life");
  await expect(story(page)).toHaveCount(0);
  await expect(welcome(page)).toContainText("M 6.2, 30 km E of Testville");
  await welcome(page).getByRole("button", { name: /What is happening on Earth/ }).click();
  await expect(card(page, "M 6.2, 30 km E of Testville")).toBeVisible();
  await expect(welcome(page)).toHaveCount(0);
  expect(seriousProblems()).toEqual([]);
});

test("while the feeds hang the welcome is there and its event door opens the list", async ({ page }) => {
  await page.route(/eonet\.gsfc\.nasa\.gov|earthquake\.usgs\.gov/, () => { /* never answered */ });
  await tourTaken(page);
  await page.goto("/#/");
  await expect(welcome(page)).toContainText("Looking for today's events…");
  await welcome(page).getByRole("button", { name: /What is happening on Earth/ }).click();
  await expect(page.locator("#drawer")).toBeVisible();
  await expect(page.getByRole("button", { name: "Events", exact: true })).toBeFocused();
});

test("closing the welcome ends the first visit", async ({ page }) => {
  await openGlobe(page, "/#/", { firstRun: true });
  await welcome(page).getByRole("button", { name: "Not now" }).click();
  await expect(welcome(page)).toHaveCount(0);
  await expect(page.locator(".globe")).toBeFocused();
  await page.reload();
  await expect(story(page)).toBeVisible();
  await expect(welcome(page)).toHaveCount(0);
});

test("the tour flies to its first place and each card leads on to the next", async ({ page }) => {
  await openGlobe(page, "/#/", { firstRun: true });
  await welcome(page).getByRole("button", { name: /Fly me somewhere spectacular/ }).click();
  const first = card(page, "Eye of the Sahara");
  await expect(first).toContainText("Place 1 of 11");
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.cameraHeightKm())).toBeLessThan(400);
  await first.getByRole("button", { name: "Next: Palm Jumeirah" }).click();
  await expect(card(page, "Palm Jumeirah")).toContainText("Place 2 of 11");
  expect(seriousProblems()).toEqual([]);
});

test.describe("with a location to share", () => {
  test.use({ geolocation: { latitude: 41.39, longitude: 2.17 }, permissions: ["geolocation"], timezoneId: "Europe/Madrid" });
  test("the visitor's card opens with who images them next, as a forecast, and nothing of it is sent or put in the address", async ({ page }) => {
    const sent: string[] = [];
    page.on("request", (r) => { if (/41\.39|2\.17\b/.test(r.url())) sent.push(r.url()); });
    await openGlobe(page, "/#/", { firstRun: true });
    await welcome(page).getByRole("button", { name: /When will a satellite photograph me/ }).click();
    const mine = card(page, "You are here");
    await expect(mine.locator(".answer")).toContainText(/should (photograph|scan|measure the air over|be) /);
    await expect(mine.locator(".answer")).toContainText("Forecast");
    await expect(mine.locator(".answer")).toContainText(/UTC \(\d\d:\d\d your time\)|right now/);
    expect(page.url()).not.toContain("41.39");
    expect(sent).toEqual([]);
  });
});

test("a refused location is explained in the welcome, which stays", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_ok, fail) => fail?.({ code: 1, message: "" } as GeolocationPositionError);
  });
  await openGlobe(page, "/#/", { firstRun: true });
  await welcome(page).getByRole("button", { name: /When will a satellite photograph me/ }).click();
  await expect(welcome(page).getByRole("status")).toHaveText("Location not shared. Click the globe or pick a place instead.");
});

test("on a phone a touched place stays in sight above the card that rises over it", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await openGlobe(page);
  await story(page).getByRole("button", { name: "Not now" }).click();
  // The lower half of the globe, where the sheet comes up.
  await page.mouse.click(PHONE.width * 0.45, PHONE.height * 0.62);
  const sheet = page.locator(".card");
  await expect(sheet).toBeVisible();
  const place = await page.evaluate(() => { const q = new URLSearchParams(location.hash.split("?")[1]); return { lat: Number(q.get("lat")), lon: Number(q.get("lon")) }; });
  // Where the touched place is on screen now, from the camera's own view.
  await expect.poll(async () => {
    const at = await page.evaluate(({ lat, lon }) => window.__eoatlas!.screenOf(lon, lat), place);
    const top = (await sheet.boundingBox())!.y;
    return at !== null && at.y > 150 && at.y < top;
  }).toBe(true);
});

for (const size of [{ width: 390, height: 664 }, { width: 360, height: 600 }, { width: 320, height: 480 }, { width: 780, height: 360 }, { width: 320, height: 256 }]) {
  test(`the welcome keeps clear of the tabs in a ${size.width} × ${size.height} window`, async ({ page }) => {
    await page.setViewportSize(size);
    await openGlobe(page, "/#/", { firstRun: true });
    await expect(welcome(page)).toBeVisible();
    await welcome(page).getByText(/^Each dot is a satellite/).scrollIntoViewIfNeeded();
    await expect(welcome(page).getByText(/^Each dot is a satellite/)).toBeInViewport();
    await welcome(page).getByRole("button", { name: /Fly me somewhere spectacular/ }).scrollIntoViewIfNeeded();
    await expect(welcome(page).getByRole("button", { name: /Fly me somewhere spectacular/ })).toBeInViewport();
    const box = (await welcome(page).boundingBox())!, tabs = (await page.locator(".hud-tabs").boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(tabs.y + tabs.height);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height);
  });
}

test.describe("on a phone's touch screen", () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true, deviceScaleFactor: 2.75 });
  test("the landing globe rests at full sharpness, fetches no relief it cannot show, and blurs nothing behind the panels", async ({ page }) => {
    const relief: string[] = [];
    page.on("request", (r) => { if (r.url().includes("elevation-tiles-prod")) relief.push(r.url()); });
    await openGlobe(page, "/#/", { firstRun: true });
    await expect.poll(() => page.evaluate(() => window.__eoatlas!.tilesLoaded()), { timeout: 60_000 }).toBe(true);
    const ratio = () => page.locator(".cesium-widget canvas").evaluate((c: HTMLCanvasElement) => c.width / c.clientWidth);
    await expect.poll(ratio).toBeCloseTo(1.5, 1);
    expect(relief).toEqual([]);
    expect(await welcome(page).evaluate((e) => getComputedStyle(e).backdropFilter)).toBe("none");
    // Closer in, where mountains show, the relief is fetched as anywhere else.
    await page.evaluate(() => window.__eoatlas!.lookFrom(86.9, 27.9, 60));
    await expect.poll(() => relief.length, { timeout: 60_000 }).toBeGreaterThan(0);
  });
});
