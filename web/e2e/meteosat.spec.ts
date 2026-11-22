import { expect, test, type Page } from "@playwright/test";
import { CORS, openGlobe, seriousProblems } from "./globe-helpers";

// Meteosat (fusion phase 5, stage 4): two rows from EUMETSAT's view service, a host the page contacts for nothing
// else. Each row names the host before it is pressed, and nothing reaches the host until a row is turned on. The
// service itself is never contacted here: its tiles are answered with a fixture of one grey.

const MTG = "Clouds every 10 minutes over Europe and Africa (Meteosat)";
const IODC = "Clouds every 15 minutes over the Indian Ocean (Meteosat)";
const NASA_CLOUDS = "Clouds every 10 minutes (infrared, GOES and Himawari)";
const EUMETVIEW = /^https:\/\/view\.eumetsat\.int\//;
const MINUTE_MS = 60_000;

/** Answers every EUMETView tile with grey 128 (−25 °C on the grey style's scale) and records what was asked. */
async function serveEumetview(page: Page): Promise<URL[]> {
  const asked: URL[] = [];
  await page.route(EUMETVIEW, (route) => {
    asked.push(new URL(route.request().url()));
    return route.fulfill({ path: "e2e/fixtures/meteosat-grey-128.png", contentType: "image/png", headers: CORS });
  });
  return asked;
}

const drawer = (page: Page) => page.locator("#drawer");
const row = (page: Page, title: string) => drawer(page).locator(".layer-card").filter({ has: page.getByLabel(title, { exact: true }) });
const layersButton = (page: Page) => page.getByRole("button", { name: "Layers", exact: true });

async function switchOn(page: Page, title: string) {
  const box = drawer(page).getByLabel(title, { exact: true });
  await box.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await box.check();
}

/** Every frame asked for is a whole step, no newer than the source can have published, from one style. */
function expectFrames(asked: URL[], path: string, style: string, stepMinutes: number, lagMinutes: number, nowMs: number) {
  expect(asked.length).toBeGreaterThan(0);
  for (const url of asked) {
    expect(url.pathname).toBe(path);
    expect(url.searchParams.get("STYLES")).toBe(style);
    expect(url.searchParams.get("BBOX")?.split(",")).toHaveLength(4);
    const frame = Date.parse(url.searchParams.get("TIME") ?? "");
    expect(frame % (stepMinutes * MINUTE_MS)).toBe(0);
    expect(frame).toBeLessThanOrEqual(nowMs - lagMinutes * MINUTE_MS);
  }
}

test("Meteosat's row names EUMETSAT's host, asks it nothing until turned on, then keys and reads its grey in °C", async ({ page }) => {
  test.setTimeout(90_000);
  const asked = await serveEumetview(page);
  await openGlobe(page);
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await page.evaluate(() => window.__eoatlas!.lookFrom(10, 30, 15_000));
  await layersButton(page).click();
  await expect(row(page, MTG)).toContainText("Turning this on asks view.eumetsat.int for its pictures; until then your browser does not contact it.");
  await expect(row(page, IODC)).toContainText("until then your browser does not contact it.");
  // Another overlay over the same ground, NASA's clouds, asks EUMETSAT nothing.
  await switchOn(page, NASA_CLOUDS);
  await page.waitForTimeout(2000);
  expect(asked).toEqual([]);

  await switchOn(page, MTG);
  await expect(row(page, MTG)).toContainText("Your browser is asking view.eumetsat.int for these pictures.");
  // One picture on top at a time: NASA's clouds are off.
  await expect(drawer(page).getByLabel(NASA_CLOUDS, { exact: true })).not.toBeChecked();
  await expect.poll(() => asked.length, { timeout: 20_000 }).toBeGreaterThan(0);
  expectFrames(asked, "/geoserver/mtg_fd/ows", "mtg_fd_ir105_hrfi_grayscale", 10, 35, Date.now());

  // EUMETSAT's credit, with the frame's year, while it shows.
  await page.getByRole("button", { name: "Data attribution" }).click();
  await expect(page.locator(".cesium-credit-lightbox")).toContainText(/EUMETSAT Meteosat product 20\d\d, from EUMETView/);
  await page.keyboard.press("Escape");

  await layersButton(page).click();
  const key = page.getByRole("region", { name: `Key for ${MTG}` });
  await expect(key.locator(".ramp-labels")).toContainText("≤ -80");
  await expect(key.locator(".ramp-labels")).toContainText("≥ 30");
  const box = await page.locator(".cesium-widget canvas").boundingBox();
  if (!box) throw new Error("no globe canvas");
  let step = 0;
  const reading = async () => {
    step += 1;
    await page.mouse.move(box.x + box.width / 2 + (step % 2) * 4, box.y + box.height / 2 + (step % 2) * 3);
    return (await key.locator(".key-reading").textContent({ timeout: 500 }).catch(() => null)) ?? "";
  };
  await expect.poll(reading, { timeout: 30_000 }).toMatch(/^Under the cursor, \d\d:\d\d UTC, \d{1,2} [A-Z][a-z]{2} \d{4} -25 °C$/);
  expect(seriousProblems()).toEqual([]);
});

test("the Indian Ocean's row asks for its own frames every fifteen minutes and reads no temperature", async ({ page }) => {
  test.setTimeout(90_000);
  const asked = await serveEumetview(page);
  await openGlobe(page);
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await page.evaluate(() => window.__eoatlas!.lookFrom(70, 10, 15_000));
  await layersButton(page).click();
  await switchOn(page, IODC);
  await expect.poll(() => asked.length, { timeout: 20_000 }).toBeGreaterThan(0);
  expectFrames(asked, "/geoserver/msg_iodc/ows", "", 15, 40, Date.now());
  await layersButton(page).click();
  const key = page.getByRole("region", { name: `Key for ${IODC}` });
  await expect(key).toContainText("Brighter: colder, so higher cloud tops");
  await expect(key).toContainText("Typical colours, not exact ones.");
  // EUMETSAT gives this picture no legend: no number is read under the cursor.
  const box = await page.locator(".cesium-widget canvas").boundingBox();
  if (!box) throw new Error("no globe canvas");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(1500);
  await expect(key.locator(".key-reading")).toHaveCount(0);
  expect(seriousProblems()).toEqual([]);
});
