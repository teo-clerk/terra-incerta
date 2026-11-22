import { expect, test, type Page } from "@playwright/test";
import { card, HOUR_MS, isoSecond, NOW_MS, openGlobe, seriousProblems } from "./globe-helpers";

// Evidence stories (fusion phase 6, stage 1): today's wildfire told in chapters from the invitation. The story sets
// the clock, draws its layers over the visitor's switches and shows the fire detections; play, pause, the chapter
// steps and the keys move it; a drag on the globe pauses it; Escape, its close button, a card or a drawer end it, and
// what the visitor had comes back: their switches, the clock's time and whether it ran. Reduced motion (the tests'
// default) cuts between chapters; one test allows motion and sees the camera fly.

const MIN = 60_000;
const DAY_MS = 24 * HOUR_MS;
const FIRST_REPORT = Math.floor((NOW_MS - 8 * DAY_MS) / 1000) * 1000;
const OLD_FIRE = {
  id: "EONET_9100", title: "Wildfire Old Burn, Lake, Oregon", categories: [{ id: "wildfires" }], sources: [{ id: "IRWIN", url: "https://irwin.doi.gov/observer/" }],
  geometry: [{ date: isoSecond(FIRST_REPORT), type: "Point", coordinates: [-120.5, 43.2], magnitudeValue: 12000, magnitudeUnit: "acres" }],
};
const BASE = Math.floor((NOW_MS - 6 * HOUR_MS) / MIN) * MIN;
const TRUE_AT = BASE + 300 * MIN;
// One fire on the old burn (within 10 km of its report), one far from it.
const FIRES = {
  feed: "fires", version: 1, generated: isoSecond(NOW_MS - 30 * MIN), true_at: isoSecond(TRUE_AT),
  source: "NASA FIRMS active fires, the last 24 hours", licence: "NASA supports full and open sharing of data",
  attribution: "Active fire data: NASA FIRMS (LANCE, ESDIS)", partial: [],
  records: {
    base: isoSecond(BASE), grid_deg: 0.05, detections: 40, fires: 2,
    id: ["f13001", "f13002"], lat: [43.21, -19.0], lon: [-120.49, 122.3], span_km: [2.1, 6.4], area_km: [0, 0], n: [6, 34],
    frp_max: [12.5, 56.0], frp_sum: [40.2, 410.5], first: [0, 30], last: [240, 300], sats: [1, 1 | 2 | 4], night: [0, 12],
  },
};
const TRUE_COLOUR = "The day's Earth in true colour (NASA VIIRS)";

const story = (page: Page) => page.evaluate(() => window.__eoatlas!.story());
const panel = (page: Page) => page.getByRole("region", { name: "Story: Wildfire Old Burn, Lake, Oregon" });
const clockMs = (page: Page) => page.evaluate(() => window.__eoatlas!.clockMs());
const heightKm = (page: Page) => page.evaluate(() => window.__eoatlas!.cameraHeightKm());
const drawnRows = (page: Page) => page.evaluate(() => window.__eoatlas!.drawnRows());

async function openWithFire(page: Page): Promise<{ toE84: string[]; firesAsked: string[] }> {
  const toE84: string[] = [];
  page.on("request", (r) => { if (/element84|e84-earth-search/.test(r.url())) toE84.push(r.url()); });
  const firesAsked: string[] = [];
  await page.route("**/data/feeds/fires.json", (route) => { firesAsked.push(route.request().url()); return route.fulfill({ json: FIRES }); });
  await openGlobe(page, "/#/", { extraEvents: [OLD_FIRE] });
  await expect(page.getByRole("region", { name: "Today's story" })).toContainText("Wildfire Old Burn, Lake, Oregon");
  return { toE84, firesAsked };
}

async function play(page: Page) {
  await page.getByRole("region", { name: "Today's story" }).getByRole("button", { name: "Play the story" }).click();
  await expect(panel(page)).toBeVisible();
  await expect.poll(async () => (await story(page))?.phase).toBe("ready");
}

test("a wildfire's story plays from the invitation: where it was first reported, then the heat; the steps and keys move it", async ({ page }) => {
  const { toE84, firesAsked } = await openWithFire(page);
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await play(page);
  const p = panel(page);
  // It plays at once, its play button focused; paused here, so each chapter can be read before it moves on.
  await expect(page.getByRole("button", { name: "Pause the story" })).toBeFocused();
  await page.evaluate(() => { window.__eoatlas!.storyAct({ type: "pause" }); window.__eoatlas!.storyAct({ type: "chapter", index: 0 }); });
  // Chapter 1: the first report's day, over that day's true colour, the clock held there.
  await expect(p).toContainText("Chapter 1 of 4");
  await expect(p.getByRole("heading", { name: "Where it was first reported" })).toBeVisible();
  await expect(p).toContainText("first reported Wildfire Old Burn, Lake, Oregon here on");
  await expect(p).toContainText("Reported as an agency reported it, not measured here.");
  await expect(p).toContainText(`From NASA's event tracker (EONET) and ${TRUE_COLOUR}.`);
  await expect.poll(() => clockMs(page)).toBe(FIRST_REPORT);
  await expect.poll(() => drawnRows(page)).toContain("viirs_true_colour");
  await expect(page.getByRole("button", { name: "Run the clock" })).toBeVisible();
  // The page's live region says the chapter.
  await expect(page.getByRole("status").filter({ hasText: "Chapter 1 of 4: Where it was first reported." })).toHaveCount(1);
  expect(firesAsked.length).toBe(1);

  // The arrow keys step a chapter (the focus is on the panel's play button).
  await expect(p.getByRole("button", { name: "Play the story" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(p).toContainText("Chapter 2 of 4");
  await expect(p.getByRole("heading", { name: "Heat seen from orbit" })).toBeVisible();
  await expect(p).toContainText("NASA FIRMS has 6 detections of heat within 10 km of the fire's latest report, by VIIRS on NOAA-20; the strongest radiated 13 MW.");
  await expect(p).toContainText("Measured by a satellite's instrument.");
  await expect.poll(() => clockMs(page)).toBe(TRUE_AT);
  await page.keyboard.press("ArrowLeft");
  await expect(p).toContainText("Chapter 1 of 4");
  // The chapter bar's parts are buttons to their chapters.
  await p.getByRole("button", { name: "Chapter 2: Heat seen from orbit" }).click();
  await expect(p).toContainText("Chapter 2 of 4");
  await expect(p.getByRole("button", { name: "Chapter 2: Heat seen from orbit" })).toHaveAttribute("aria-current", "step");

  // Play moves the story's time on; pause holds it.
  const before = (await story(page))!.elapsedSec;
  await p.getByRole("button", { name: "Play the story" }).click();
  await expect.poll(async () => (await story(page))!.elapsedSec).toBeGreaterThan(before);
  await p.getByRole("button", { name: "Pause the story" }).click();
  const paused = (await story(page))!.elapsedSec;
  await page.waitForTimeout(600);
  expect((await story(page))!.elapsedSec).toBe(paused);

  // The 10 m chapters ask first (sentinel2.spec plays them); Next past both ends the story: the panel says so.
  await p.getByRole("button", { name: "Next chapter" }).click();
  await expect(p.getByRole("button", { name: "Show the pictures" })).toBeVisible();
  await p.getByRole("button", { name: "Next chapter" }).click();
  await expect(p).toContainText("Chapter 4 of 4");
  await p.getByRole("button", { name: "Next chapter" }).click();
  await expect(p).toContainText("The end of the story");
  expect((await story(page))!.ended).toBe(true);
  await expect(p.getByRole("button", { name: "Play the story again" })).toBeVisible();
  await p.getByRole("button", { name: "Done" }).click();
  await expect(p).toBeHidden();
  expect(toE84).toEqual([]);
  expect(seriousProblems()).toEqual([]);
});

test("Escape ends a story and gives back the visitor's switches, clock time and paused clock", async ({ page }) => {
  await openWithFire(page);
  // The visitor's own choices: the day in false colour, with smoke and haze over it.
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  const layersDrawer = page.locator("#drawer");
  await layersDrawer.getByLabel(/^The day's Earth in false colour/).check();
  await layersDrawer.getByLabel(/^Smoke, dust and haze/).check();
  await page.keyboard.press("Escape");
  await expect(layersDrawer).toBeHidden();
  await page.getByRole("button", { name: "Pause the clock" }).click();
  const before = await clockMs(page);
  const rows = await drawnRows(page);
  expect(rows).toEqual(expect.arrayContaining(["viirs_false_colour", "aerosol_depth"]));
  expect(rows).not.toContain("viirs_true_colour");
  await play(page);
  // The story's picture is drawn over theirs; their overlay is set aside while it plays.
  await expect.poll(() => drawnRows(page)).toContain("viirs_true_colour");
  expect(await drawnRows(page)).not.toContain("viirs_false_colour");
  expect(await drawnRows(page)).not.toContain("aerosol_depth");
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeHidden();
  expect(await story(page)).toBeNull();
  // Within a millisecond: Cesium's Julian dates do not round-trip every millisecond exactly.
  await expect.poll(async () => Math.abs((await clockMs(page)) - before)).toBeLessThanOrEqual(1);
  await expect(page.getByRole("button", { name: "Run the clock" })).toBeVisible();
  await expect(page.locator(".globe")).toBeFocused();
  await expect.poll(() => drawnRows(page)).toEqual(rows);
});

test("a running clock is given back moved on by the time the story took, at its speed", async ({ page }) => {
  await openWithFire(page);
  const startMs = await clockMs(page);
  const wallStart = Date.now();
  await play(page);
  await expect.poll(() => clockMs(page)).toBe(FIRST_REPORT);
  await page.getByRole("button", { name: "End the story" }).click();
  await expect(panel(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Pause the clock" })).toBeVisible();
  // The clock runs at 60×: it is back near where it would have been had no story been told.
  const elapsedWall = Date.now() - wallStart;
  const back = await clockMs(page);
  expect(back).toBeGreaterThan(startMs);
  expect(back - startMs).toBeLessThan((elapsedWall + 5000) * 60);
});

test("a drag on the globe pauses the story; opening a drawer ends it", async ({ page }) => {
  await openWithFire(page);
  await play(page);
  expect((await story(page))!.playing).toBe(true);
  const box = (await page.locator(".cesium-widget canvas").boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.42, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await story(page))!.playing).toBe(false);
  await expect(panel(page).getByRole("button", { name: "Play the story" })).toBeVisible();
  await page.getByRole("button", { name: "Events", exact: true }).click();
  await expect(panel(page)).toBeHidden();
  expect(await story(page)).toBeNull();
});

test("with reduced motion a chapter is a cut; allowed, the camera flies to it", async ({ page }) => {
  await openWithFire(page);
  await play(page);
  // Cut: the camera is over the fire at once, 2,000 km up.
  await expect.poll(() => heightKm(page)).toBeLessThan(2100);
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeHidden();

  // Allow motion and play it again on a fresh page, which offers the story again from the whole Earth.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.reload();
  await expect.poll(() => page.evaluate(() => typeof window.__eoatlas?.cameraHeightKm === "function")).toBe(true);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.getByRole("region", { name: "Today's story" })).toBeVisible();
  const start = await heightKm(page);
  await play(page);
  // Part way through the 4-second flight the camera is between where it was and the chapter's 2,000 km.
  // A tick moves the story at most a quarter of a second, so a slow software-drawn frame rate slows it: generous waits.
  await expect.poll(async () => (await story(page))!.elapsedSec, { timeout: 20_000 }).toBeGreaterThan(1);
  const mid = await heightKm(page);
  expect(mid).toBeGreaterThan(2100);
  expect(mid).toBeLessThan(start);
  await expect.poll(async () => (await story(page))!.elapsedSec, { timeout: 45_000 }).toBeGreaterThan(4.2);
  await expect.poll(() => heightKm(page)).toBeLessThan(2100);
});

test("with the fire file already loaded the story plays at once, its play button focused, so Space pauses it", async ({ page }) => {
  const { firesAsked } = await openWithFire(page);
  // The Events drawer fetches the fire detections; closing it brings the invitation back.
  await page.getByRole("button", { name: "Events", exact: true }).click();
  await expect.poll(() => firesAsked.length).toBe(1);
  await expect(page.locator("#drawer")).toContainText("Fire detections");
  await page.keyboard.press("Escape");
  await expect(page.locator("#drawer")).toBeHidden();
  await play(page);
  await expect(page.getByRole("button", { name: "Pause the story" })).toBeFocused();
  await page.locator(".globe").focus();
  await page.keyboard.press("Space");
  await expect.poll(async () => (await story(page))!.playing).toBe(false);
  expect(firesAsked.length).toBe(1);
});

test("a quake's invitation offers no story to play", async ({ page }) => {
  await openGlobe(page, "/#/");
  const offer = page.getByRole("region", { name: "Today's story" });
  await expect(offer).toContainText("M 6.2, 30 km E of Testville");
  await expect(offer.getByRole("button", { name: "Take me there" })).toBeVisible();
  await expect(offer.getByRole("button", { name: "Play the story" })).toHaveCount(0);
});

test("the old burn's card still opens from the invitation's Take me there", async ({ page }) => {
  await openWithFire(page);
  await page.getByRole("region", { name: "Today's story" }).getByRole("button", { name: "Take me there" }).click();
  await expect(card(page, "Wildfire Old Burn, Lake, Oregon")).toBeVisible();
});
