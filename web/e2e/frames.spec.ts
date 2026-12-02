import { expect, test, type Page } from "@playwright/test";
import { CORS, openGlobe, seriousProblems } from "./globe-helpers";

// Frame layers (fusion phase 5, stage 1): clouds every ten minutes from three geostationary discs under one switch,
// stepping with the clock's time. The newest frame shown is never newer than the source can have published; a frame
// that fails is marked missing and the one before it shows, and the key says both; the landing asks for none.

const CLOUDS = "Clouds every 10 minutes (infrared, GOES and Himawari)";
const DISCS = ["GOES-East", "GOES-West", "Himawari"] as const;
const STEP_MS = 10 * 60_000;
const LAG_MS = 60 * 60_000;
const TIME = /\/default\/(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)\//;

type Asked = Record<(typeof DISCS)[number], string[]>;

/** Answers every disc's tiles with one fixture picture, records the frame times asked for, and fails the first frame
 * of GOES-East asked for if ``failFirst``. */
async function serveDiscs(page: Page, { failFirst = false } = {}): Promise<Asked> {
  const asked: Asked = { "GOES-East": [], "GOES-West": [], Himawari: [] };
  let failed: string | null = null;
  await page.route(/gibs\.earthdata\.nasa\.gov\/wmts\/epsg3857\/best\/(GOES-East|GOES-West|Himawari)_A[BH]I_Band13_Clean_Infrared\//, (route) => {
    const url = route.request().url();
    const disc = DISCS.find((d) => url.includes(`/${d}_`))!;
    const time = TIME.exec(url)?.[1] ?? "";
    asked[disc].push(time);
    if (failFirst && disc === "GOES-East" && (failed === null || failed === time)) {
      failed = time;
      return route.fulfill({ status: 404, body: "", headers: CORS });
    }
    return route.fulfill({ path: "e2e/fixtures/sst-18c.png", contentType: "image/png", headers: CORS });
  });
  return asked;
}

const hhmm = (iso: string) => iso.slice(11, 16);

/** The newest frame published moves on every ten minutes of the wall clock: start a test well clear of that moment,
 * so the frame the page shows is the one the test expects. */
async function clearOfFrameBoundary(page: Page) {
  const toBoundary = STEP_MS - ((Date.now() - LAG_MS) % STEP_MS);
  if (toBoundary < 45_000) await page.waitForTimeout(toBoundary + 1000);
}
const token = (ms: number) => `${new Date(ms).toISOString().slice(0, 19)}Z`;
const key = (page: Page) => page.getByRole("region", { name: `Key for ${CLOUDS}` });
/** A frame on another UTC day than the clock is named with its date (just after midnight UTC, the newest is). */
const ON_DAY = "(?: on \\d{1,2} [A-Z][a-z]{2} \\d{4})?";

async function cloudsOn(page: Page) {
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  const box = page.locator("#drawer").getByLabel(CLOUDS);
  await box.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await box.check();
  await page.getByRole("button", { name: "Layers", exact: true }).click();
}

test("the clouds step with the clock: the newest published frame now, the frame a day back after a day's step", async ({ page }) => {
  test.setTimeout(90_000);
  const asked = await serveDiscs(page);
  await clearOfFrameBoundary(page);
  await openGlobe(page);
  expect(asked["GOES-East"]).toEqual([]);
  await cloudsOn(page);
  // Over the eastern Pacific all three discs are in view.
  await page.evaluate(() => window.__eoatlas!.lookFrom(-150, 10, 22_000));
  await expect(key(page).locator(".plate-when")).toHaveText(new RegExp(`^Frame of \\d\\d:\\d\\d UTC${ON_DAY}, (1 h|1 h \\d+ min) before the clock · latest published$`));
  // All three discs are drawn under the one switch, and none is asked for a frame its source cannot have published.
  await expect.poll(() => DISCS.every((d) => asked[d].length > 0)).toBe(true);
  const newest = Date.now() - LAG_MS;
  for (const d of DISCS) for (const t of asked[d]) expect(Date.parse(t)).toBeLessThanOrEqual(newest + 1000);
  // A day back: the frame at the clock's time, which is long published.
  const clockMs = await page.evaluate(() => window.__eoatlas!.clockMs());
  const wanted = token(Math.floor((clockMs - 86_400_000) / STEP_MS) * STEP_MS);
  const request = page.waitForRequest((r) => r.url().includes(`GOES-East_ABI_Band13_Clean_Infrared/default/${wanted}/`));
  await page.getByRole("button", { name: "Clock", exact: true }).click();
  await page.getByRole("button", { name: "Back one day" }).click();
  await request;
  await expect(key(page).locator(".plate-when")).toHaveText(new RegExp(`^Frame of ${hhmm(wanted)} UTC${ON_DAY}, (\\d+ min before the clock|at the clock's time)$`));
  expect(seriousProblems()).toEqual([]);
});

test("a frame that fails keeps the one before it, and the key names both", async ({ page }) => {
  test.setTimeout(90_000);
  const asked = await serveDiscs(page, { failFirst: true });
  await clearOfFrameBoundary(page);
  await openGlobe(page);
  await cloudsOn(page);
  await page.evaluate(() => window.__eoatlas!.lookFrom(-150, 10, 22_000));
  await expect.poll(() => asked["GOES-East"].length).toBeGreaterThan(0);
  const failed = asked["GOES-East"][0];
  const before = token(Date.parse(failed) - STEP_MS);
  await expect.poll(() => asked["GOES-East"].includes(before), { timeout: 20_000 }).toBe(true);
  await expect(key(page).locator(".plate-when")).toContainText(`Frame of ${hhmm(before)} UTC`);
  await expect(key(page).locator(".plate-when")).toContainText(`(no frame at ${hhmm(failed)})`);
  // The other discs keep their own frame: one disc's gap is not theirs.
  expect(asked["GOES-West"]).toContain(failed);
});

test("the value under the cursor is read from the disc drawn there, for the frame on screen", async ({ page }) => {
  test.setTimeout(90_000);
  await serveDiscs(page);
  await clearOfFrameBoundary(page);
  await openGlobe(page);
  await cloudsOn(page);
  // Straight over Himawari's half: the reading comes from its disc, not GOES-East's, and names the frame's time.
  await page.evaluate(() => window.__eoatlas!.lookFrom(140, 0, 22_000));
  const box = await page.locator(".cesium-widget canvas").boundingBox();
  if (!box) throw new Error("no globe canvas");
  let step = 0;
  const reading = async () => {
    step += 1;
    await page.mouse.move(box.x + box.width / 2 + (step % 2) * 4, box.y + box.height / 2 + (step % 2) * 3);
    return (await key(page).locator(".key-reading").textContent({ timeout: 500 }).catch(() => null)) ?? "";
  };
  // The fixture is one colour of the sea-temperature key, which is not in the infrared key: the reading says so,
  // proving a tile was read, and its label is the frame's time, not a broken date.
  await expect.poll(reading, { timeout: 30_000 }).toMatch(/^Under the cursor, \d\d:\d\d UTC, \d{1,2} [A-Z][a-z]{2} \d{4} This colour is not in the key/);
});

test("a day ahead, past the newest frame and its age limit, the clock's popover says until when the clouds have frames", async ({ page }) => {
  test.setTimeout(90_000);
  await serveDiscs(page);
  await openGlobe(page);
  await cloudsOn(page);
  await page.getByRole("button", { name: "Clock", exact: true }).click();
  // The frames' note only: the orbit data's own note shares the class, and it shows at "now" once the committed
  // orbit catalogue is a few days old.
  const note = page.locator(".clock-pop .clock-note", { hasText: "from the frames of" });
  await expect(note).toHaveCount(0);
  await page.getByRole("button", { name: "Forward one day" }).click();
  await expect(note).toHaveText(new RegExp(`^Nothing at this time from the frames of “${CLOUDS.replace(/[()]/g, "\\$&")}”, which cover times up to \\d\\d:\\d\\d UTC, \\d{1,2} [A-Z][a-z]{2} \\d{4}\\.$`));
  await page.getByRole("button", { name: "Back one day" }).click();
  await expect(note).toHaveCount(0);
});

test("a frame layer that is off makes nothing as the clock moves, yet its row names the frame it would show, and turned on it shows that one", async ({ page }) => {
  test.setTimeout(90_000);
  const asked = await serveDiscs(page);
  await clearOfFrameBoundary(page);
  await openGlobe(page);
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await page.getByRole("button", { name: "Clock", exact: true }).click();
  await page.getByRole("button", { name: "Back one day" }).click();
  const clockMs = await page.evaluate(() => window.__eoatlas!.clockMs());
  const wanted = token(Math.floor(clockMs / STEP_MS) * STEP_MS);
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  const box = page.locator("#drawer").getByLabel(CLOUDS, { exact: true });
  const row = page.locator("#drawer .layer-card").filter({ has: page.getByLabel(CLOUDS, { exact: true }) });
  await expect(row.locator(".layer-line").first()).toContainText(`Frame of ${hhmm(wanted)} UTC`);
  expect(asked["GOES-East"]).toEqual([]);

  // Turned on, it shows the frame its row named, over the Americas where GOES-East looks.
  await page.evaluate(() => window.__eoatlas!.lookFrom(-75, 10, 22_000));
  const request = page.waitForRequest((r) => r.url().includes(`GOES-East_ABI_Band13_Clean_Infrared/default/${wanted}/`));
  await box.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await box.check();
  await request;
  // Polled: the request is seen before the route that answers it has noted it.
  await expect.poll(() => [...new Set(asked["GOES-East"])]).toEqual([wanted]);
  expect(seriousProblems()).toEqual([]);
});
