import { expect, test, type Page } from "@playwright/test";
import { card, CORS, HOUR_MS, isoSecond, NOW_MS, openGlobe, seriousProblems } from "./globe-helpers";

// Evidence stories (fusion phase 6, stages 1 and 3): today's wildfire or storm told in chapters from the invitation. The story sets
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
  // Reached with Next while paused, the end is said too, not only shown.
  await expect(page.getByRole("status").filter({ hasText: /^The end of the story\./ })).toHaveCount(1);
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

test("moving into a chapter's words pauses the story, says so, and stepping a chapter keeps the focus on the words", async ({ page }) => {
  await openWithFire(page);
  await play(page);
  const p = panel(page);
  await expect.poll(async () => (await story(page))!.playing).toBe(true);
  await p.getByRole("region", { name: "The chapter's words" }).focus();
  await expect.poll(async () => (await story(page))!.playing).toBe(false);
  await expect(page.getByRole("status").filter({ hasText: /^Paused\.$/ })).toHaveCount(1);
  const at = (await story(page))!.index;
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await story(page))!.index).toBe(at + 1);
  // The words were replaced by the next chapter's, and the focus went to them, not to the page.
  await expect(p.getByRole("region", { name: "The chapter's words" })).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: `Chapter ${at + 2} of 4:` })).toHaveCount(1);
  await page.keyboard.press("Space");
  await expect.poll(async () => (await story(page))!.playing).toBe(false);
});

test("focus put back on the words after a chapter change does not pause the story", async ({ page }) => {
  await openWithFire(page);
  await play(page);
  const p = panel(page);
  await p.getByRole("region", { name: "The chapter's words" }).focus();
  await expect.poll(async () => (await story(page))!.playing).toBe(false);
  // Played again without moving the focus (as a mouse press on a button Safari does not focus would), then on to the
  // next chapter: its words take the focus, and the story plays on.
  await page.evaluate(() => window.__eoatlas!.storyAct({ type: "play" }));
  await expect.poll(async () => (await story(page))!.playing).toBe(true);
  const at = (await story(page))!.index;
  await page.evaluate(() => window.__eoatlas!.storyAct({ type: "next" }));
  await expect.poll(async () => (await story(page))!.index).toBe(at + 1);
  await expect(p.getByRole("region", { name: "The chapter's words" })).toBeFocused();
  await page.waitForTimeout(400);
  expect((await story(page))!.playing).toBe(true);
});

/** Whether the point at the middle of an element is the element: in sight, not cut by a scroller, not covered. */
const reachable = (l: import("@playwright/test").Locator) => l.evaluate((el) => {
  const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return r.width > 0 && r.height > 0 && !!hit && el.contains(hit);
});

test("on a phone the 10 m question's buttons stay in sight, its words scrolling beneath them", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openWithFire(page);
  await play(page);
  await page.evaluate(() => { window.__eoatlas!.storyAct({ type: "pause" }); window.__eoatlas!.storyAct({ type: "chapter", index: 2 }); });
  const p = panel(page);
  const show = p.getByRole("button", { name: "Show the pictures" });
  await expect(show).toBeVisible();
  // Once the panel has come in.
  await expect.poll(() => reachable(show)).toBe(true);
  expect(await reachable(p.getByRole("button", { name: "End the story here" }))).toBe(true);
  expect(await reachable(p.getByRole("button", { name: "Play the story" }))).toBe(true);
});

test("on a phone the close-up's credit stays clear under the story's panel, its 10 m question included", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // Esri answered with a made-up pixel: only where its credit lands is looked at here (detail.spec.ts for the rest).
  const pixel = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  await page.route("https://server.arcgisonline.com/**", (route) =>
    route.fulfill({ body: route.request().url().endsWith("/19/0/0") ? pixel : Buffer.concat([pixel, Buffer.alloc(16)]), contentType: "image/png", headers: CORS }));
  await openWithFire(page);
  await play(page);
  await page.evaluate(() => { window.__eoatlas!.storyAct({ type: "pause" }); window.__eoatlas!.storyAct({ type: "chapter", index: 2 }); });
  const show = panel(page).getByRole("button", { name: "Show the pictures" });
  await expect(show).toBeVisible();
  await page.evaluate(() => window.__eoatlas!.lookFrom(2.17, 41.39, 2));
  await expect(page.locator(".credits").getByText(/Powered by Esri/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const credits = document.querySelector(".credits");
    const line = credits?.getBoundingClientRect();
    const slot = document.querySelector(".story-slot")?.getBoundingClientRect();
    if (!credits || !line || !slot || !line.height || line.top < slot.bottom) return false;
    return credits.contains(document.elementFromPoint(line.x + line.width / 2, line.y + line.height / 2));
  })).toBe(true);
  await expect.poll(() => reachable(show)).toBe(true);
});

for (const size of [{ width: 568, height: 320 }, { width: 320, height: 256 }, { width: 375, height: 548 }]) {
  test(`in a window ${size.width} by ${size.height} the whole panel scrolls, its controls and question in sight`, async ({ page }) => {
    await page.setViewportSize(size);
    // From its link: in a window this small the invitation has no room (written down in the phase's plan).
    await page.route("**/data/feeds/fires.json", (route) => route.fulfill({ json: FIRES }));
    await openGlobe(page, "/#/?story=wildfire:eonet-EONET_9100", { extraEvents: [OLD_FIRE] });
    await expect(panel(page)).toBeVisible({ timeout: 30_000 });
    await expect.poll(async () => (await story(page))?.phase, { timeout: 30_000 }).toBe("ready");
    await page.evaluate(() => { window.__eoatlas!.storyAct({ type: "pause" }); window.__eoatlas!.storyAct({ type: "chapter", index: 1 }); });
    const p = panel(page);
    // The words are laid out whole (they do not scroll inside a squeezed box)...
    const words = p.getByRole("region", { name: "The chapter's words" });
    expect(await words.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    expect(await words.evaluate((el) => el.clientHeight)).toBeGreaterThan(60);
    // ...the controls are in sight as it opens, without scrolling...
    await expect.poll(() => reachable(p.getByRole("button", { name: "Play the story" }))).toBe(true);
    expect(await reachable(p.getByRole("button", { name: "Next chapter" }))).toBe(true);
    // ...and each part of the panel can be brought into sight.
    for (const part of [p.getByRole("heading", { name: "Heat seen from orbit" }), p.getByText(/NASA FIRMS has 6 detections/)]) {
      await part.scrollIntoViewIfNeeded();
      expect(await reachable(part)).toBe(true);
    }
    // On the 10 m chapter, its question's buttons are in sight too, with the controls.
    await page.evaluate(() => window.__eoatlas!.storyAct({ type: "chapter", index: 2 }));
    await expect.poll(() => reachable(p.getByRole("button", { name: "Show the pictures" }))).toBe(true);
    expect(await reachable(p.getByRole("button", { name: "Play the story" }))).toBe(true);
  });
}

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

// The storm story (stage 3): XAVIER-26 as GDACS's file has it, dated relative to now, on an EONET storm of its name.
const SIX_H = 6 * HOUR_MS;
const ISSUED = Math.floor((NOW_MS - SIX_H) / SIX_H) * SIX_H;
const spt = (dh: number, lon: number, lat: number, cls = "TS") => ({ at: isoSecond(ISSUED + dh * HOUR_MS), lon, lat, class: cls });
const TRACK_H = [-48, -36, -24, -12, 0];
const STEPS = TRACK_H.map((h) => ISSUED + h * HOUR_MS);
const XAVIER = {
  id: "gdacs-1001350", name: "XAVIER-26", title: "Tropical Cyclone XAVIER-26", alert: "green", countries: "Cook Islands, American Samoa",
  agency: "JTWC", lat: -11.6, lon: -167.6, max_wind_kmh: 241, severity: null, issued: isoSecond(ISSUED),
  track: [spt(-48, -161, -8.5, "TD"), spt(-36, -162.6, -8.9), spt(-24, -164, -9.6), spt(-12, -165.5, -10.4, "HU"), spt(0, -167.6, -11.6, "HU")],
  forecast: [spt(12, -168.7, -11.8), spt(24, -169.5, -12)],
  cone: [[[[-167.6, -11.6], [-170, -11], [-170.3, -12.9], [-167.6, -11.6]]]],
  report: "https://www.gdacs.org/report.aspx?eventid=1001350&episodeid=20&eventtype=TC",
};
const XAVIER_EVENT = {
  id: "EONET_9200", title: "Tropical Cyclone Xavier", categories: [{ id: "severeStorms" }], sources: [{ id: "JTWC", url: "https://www.metoc.navy.mil/jtwc/jtwc.html" }],
  geometry: [
    { date: isoSecond(ISSUED - 24 * HOUR_MS), type: "Point", coordinates: [-164, -9.6], magnitudeValue: 50, magnitudeUnit: "kts" },
    { date: isoSecond(ISSUED), type: "Point", coordinates: [-167.5, -11.5], magnitudeValue: 70, magnitudeUnit: "kts" },
  ],
};
const cycloneFile = (feed: string, records: object[]) => ({
  feed, version: 1, generated: isoSecond(NOW_MS - HOUR_MS), true_at: isoSecond(ISSUED), source: feed, licence: "GDACS terms of use",
  attribution: "Tropical cyclone alerts and tracks: GDACS; automatic, not reviewed by people", partial: [], records,
});
const stormPanel = (page: Page) => page.getByRole("region", { name: "Story: Tropical Cyclone Xavier" });
const drawnCyclones = (page: Page) => page.evaluate(() => window.__eoatlas!.cyclonesDrawn());

async function playStorm(page: Page, records: object[] = [XAVIER]): Promise<string[]> {
  const asked: string[] = [];
  await page.route("**/data/feeds/cyclones-gdacs.json", (route) => { asked.push(route.request().url()); return route.fulfill({ json: cycloneFile("cyclones-gdacs", records) }); });
  await page.route("**/data/feeds/cyclones-nhc.json", (route) => route.fulfill({ json: cycloneFile("cyclones-nhc", []) }));
  await openGlobe(page, "/#/", { extraEvents: [XAVIER_EVENT] });
  const offer = page.getByRole("region", { name: "Today's story" });
  await expect(offer).toContainText("Tropical Cyclone Xavier");
  // Nothing of the cyclone files is fetched before the press.
  expect(asked).toEqual([]);
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await offer.getByRole("button", { name: "Play the story" }).click();
  await expect(stormPanel(page)).toBeVisible();
  await expect.poll(async () => (await story(page))?.phase, { timeout: 30_000 }).toBe("ready");
  return asked;
}

test("a storm's story steps along its track point by point, then its forecast and cone, its clouds now and the wind", async ({ page }) => {
  // The press fetches GDACS's file once.
  expect(await playStorm(page)).toHaveLength(1);
  const p = stormPanel(page);
  expect((await story(page))!.chapters).toEqual(["Its track so far", "Where it may go", "Its clouds now", "The wind around it"]);
  await expect(p).toContainText("JTWC, through GDACS, placed its centre 5 times");
  // The clock lands only on the track's positions, in order, as the chapter plays.
  // Before NASA's tracker first reported the storm there is no EONET mark, so the cyclone's own mark leads the line.
  // The story moves only as frames are drawn, at most a quarter of a second each (stories/playback.ts), so the third
  // position takes a dozen frames or more: a hosted runner draws about one a second. No wait of its own here: the
  // config's is the longer one there.
  const seen: number[] = [];
  const earlyMarks: number[] = [];
  await expect.poll(async () => {
    const s = await page.evaluate(() => ({ at: window.__eoatlas!.clockMs(), index: window.__eoatlas!.story()!.index, drawn: window.__eoatlas!.cyclonesDrawn() }));
    if (s.index === 0) seen.push(s.at);
    if (s.index === 0 && s.at < ISSUED - 24 * HOUR_MS && s.drawn) earlyMarks.push(s.drawn.marks);
    return new Set(seen).size;
  }, { intervals: [150] }).toBeGreaterThanOrEqual(3);
  expect(earlyMarks.length).toBeGreaterThan(0);
  expect(Math.min(...earlyMarks)).toBeGreaterThanOrEqual(1);
  expect(seen.every((t) => STEPS.some((s) => Math.abs(s - t) <= 1))).toBe(true);
  expect([...seen].sort((a, b) => a - b)).toEqual(seen);
  expect((await drawnCyclones(page))!.tracks).toBeGreaterThanOrEqual(1);
  // The visitor's own clock play cannot pull the story off its steps while it plays.
  await page.getByRole("button", { name: "Run the clock" }).click();
  await page.waitForTimeout(600);
  const now = await clockMs(page);
  expect(STEPS.some((s) => Math.abs(s - now) <= 1)).toBe(true);
  // Paused, the step holds, even against the clock's own play.
  await p.getByRole("button", { name: "Pause the story" }).click();
  const held = await clockMs(page);
  expect(STEPS.some((s) => Math.abs(s - held) <= 1)).toBe(true);
  await page.getByRole("button", { name: "Run the clock" }).click();
  await page.waitForTimeout(1500);
  expect(Math.abs((await clockMs(page)) - held)).toBeLessThanOrEqual(1);

  // The forecast, at its issue, with its cone.
  await page.evaluate(() => window.__eoatlas!.storyAct({ type: "chapter", index: 1 }));
  await expect(p.getByRole("heading", { name: "Where it may go" })).toBeVisible();
  await expect(p).toContainText("the pale cone where it should stay about two times in three");
  await expect.poll(async () => Math.abs((await clockMs(page)) - ISSUED)).toBeLessThanOrEqual(1);
  await expect.poll(async () => { const d = await drawnCyclones(page); return d ? d.forecasts >= 1 && d.cones >= 1 : false; }).toBe(true);

  // Its clouds now, from GOES-West, then the wind.
  await page.evaluate(() => window.__eoatlas!.storyAct({ type: "chapter", index: 2 }));
  await expect(p).toContainText("Cloud tops in infrared from GOES-West");
  await expect.poll(() => drawnRows(page)).toContain("goes_east_infrared");
  await page.evaluate(() => window.__eoatlas!.storyAct({ type: "chapter", index: 3 }));
  await expect(p).toContainText("clockwise, as south of the equator");
  await expect(page.getByRole("region", { name: "Key for the wind at 10 m" })).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => drawnRows(page)).not.toContain("goes_east_infrared");

  await page.keyboard.press("Escape");
  await expect(p).toBeHidden();
  await expect(page.getByRole("region", { name: "Key for the wind at 10 m" })).toHaveCount(0);
  expect(seriousProblems()).toEqual([]);
});

test("a storm with no record in the cyclone files tells where NASA's tracker placed it, and says why the rest is missing", async ({ page }) => {
  await playStorm(page, []);
  const p = stormPanel(page);
  expect((await story(page))!.chapters).toEqual(["Where it is", "Its clouds now", "The wind around it"]);
  await expect(p).toContainText("NASA's event tracker last placed Tropical Cyclone Xavier here");
  await expect(p).toContainText("with winds of 70 kn");
  await expect(p).toContainText("No track or forecast for it is in the cyclone files");
  expect(seriousProblems()).toEqual([]);
});
