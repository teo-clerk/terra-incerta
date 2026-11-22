// The wind (fusion phase 5, stage 3): nothing at landing; its switch fetches wind.json once from this site; moving
// trails hold frames while the clock is paused, still lines (reduced motion) hold none; the plate names the forecast
// and the time, reads the wind under the cursor, and says so when the clock leaves the forecast. The file is made here
// for the test's own time (the committed sample covers one day only), with the same wind everywhere: 10 m/s from the
// west.

import { expect, test, type Page } from "@playwright/test";
import { HOUR_MS, isoSecond, openGlobe, seriousProblems } from "./globe-helpers";

const N = 360 * 181;
const SIX_H = 6 * HOUR_MS;
/** A cycle 6 to 12 hours before now, so now falls inside its 18 hours. */
const ISSUED = Math.floor(Date.now() / SIX_H) * SIX_H - SIX_H;
const pad = (n: number) => String(n).padStart(2, "0");
const hhmm = (ms: number) => `${pad(new Date(ms).getUTCHours())}:${pad(new Date(ms).getUTCMinutes())}`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (ms: number) => { const d = new Date(ms); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };

const windFile = JSON.stringify({
  feed: "wind", version: 1, generated: isoSecond(ISSUED + 4 * HOUR_MS), true_at: isoSecond(ISSUED),
  source: "NOAA GFS 1° forecast (a test file)", licence: "NOAA open data", attribution: "Contains modified NOAA GFS data", partial: [],
  records: {
    grid: { nx: 360, ny: 181, lo1: 0, la1: 90, dx: 1, dy: 1 }, issued: isoSecond(ISSUED),
    steps: Array.from({ length: 7 }, (_, k) => ({ valid: isoSecond(ISSUED + 3 * k * HOUR_MS), u: new Array(N).fill(100), v: new Array(N).fill(0) })),
  },
});

async function serveWind(page: Page): Promise<string[]> {
  const asked: string[] = [];
  await page.route("**/data/feeds/wind.json", (route) => {
    asked.push(route.request().url());
    return route.fulfill({ status: 200, contentType: "application/json", body: windFile });
  });
  return asked;
}

const plate = (page: Page) => page.getByRole("region", { name: "Key for the wind at 10 m" });
const canvas = (page: Page) => page.locator("canvas.wind-canvas");
const drawn = (page: Page) => page.evaluate(() => window.__eoatlas!.frameStats().drawn);

async function windOn(page: Page) {
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  const box = page.locator("#drawer").getByLabel("Wind at 10 m");
  await box.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await box.check();
  await page.getByRole("button", { name: "Layers", exact: true }).click();
}

/** Waits until no frame is drawn for 1.5 s; false if frames keep coming for ``timeout``. */
async function quiet(page: Page, timeout: number): Promise<boolean> {
  const end = Date.now() + timeout;
  let last = await drawn(page);
  while (Date.now() < end) {
    await page.waitForTimeout(1500);
    const now = await drawn(page);
    if (now === last) return true;
    last = now;
  }
  return false;
}

test("the switch fetches the wind once, draws moving trails on the near side, holds frames and names the forecast", async ({ page }) => {
  test.setTimeout(120_000);
  const asked = await serveWind(page);
  await openGlobe(page);
  // openGlobe asks for reduced motion (as every globe test does); the trails need motion allowed.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.waitForTimeout(1500);
  expect(asked).toEqual([]);
  await windOn(page);
  await expect(canvas(page)).toHaveAttribute("data-form", "particles", { timeout: 30_000 });
  expect(asked).toHaveLength(1);
  const clockMs = await page.evaluate(() => window.__eoatlas!.clockMs());
  await expect(plate(page).locator(".plate-when")).toHaveText(`GFS forecast of ${hhmm(ISSUED)} UTC, ${day(ISSUED)} · for ${
    new Date(clockMs).toISOString().slice(0, 10) === new Date(ISSUED).toISOString().slice(0, 10) ? `${hhmm(clockMs)} UTC` : `${hhmm(clockMs)} UTC, ${day(clockMs)}`}`);
  await expect.poll(() => canvas(page).getAttribute("data-drawn").then(Number), { timeout: 20_000 }).toBeGreaterThan(200);

  // The paused clock alone would let the globe sleep (render.spec.ts); the moving trails keep it drawing, as fast as
  // the renderer goes (a software renderer here: a few frames a second).
  // After the wake that the last input started (renderHolds.ts: a second and six frames), only a hold keeps drawing.
  await page.waitForTimeout(3000);
  const before = await drawn(page);
  await expect.poll(() => drawn(page), { timeout: 30_000 }).toBeGreaterThan(before + 8);
  const stats = await page.evaluate(() => window.__eoatlas!.frameStats());
  test.info().annotations.push({ type: "frames while held", description: `median ${stats.medianMs.toFixed(1)} ms` });

  // The wind's projection puts a point where Cesium does, and draws nothing over space (the home view's corners).
  const far = await page.evaluate(() => {
    const c = document.querySelector("canvas.wind-canvas") as HTMLCanvasElement & { windProbe: (lon: number, lat: number) => { x: number; y: number } | null };
    return [[12.5, 41.9], [-10, 20], [30, -10]].map(([lon, lat]) => {
      const mine = c.windProbe(lon, lat), cesium = window.__eoatlas!.pageXYOf(lon, lat, 0);
      return mine && cesium ? Math.hypot(mine.x - cesium.x, mine.y - cesium.y) : -1;
    });
  });
  for (const d of far.filter((x) => x >= 0)) expect(d).toBeLessThan(1.5);
  const corners = await page.evaluate(() => {
    const c = document.querySelector("canvas.wind-canvas") as HTMLCanvasElement;
    const g = c.getContext("2d")!;
    const painted = (x: number, y: number, w: number, h: number) => g.getImageData(x, y, w, h).data.filter((_, i) => i % 4 === 3 && _ > 0).length;
    const s = Math.round(c.width * 0.08);
    return { corner: painted(0, 0, s, s) + painted(c.width - s, c.height - s, s, s), centre: painted(c.width / 2 - s, c.height / 2 - s, 2 * s, 2 * s) };
  });
  expect(corners.corner).toBe(0);
  expect(corners.centre).toBeGreaterThan(0);

  // Under the cursor: the file's 10 m/s from the west.
  const at = await page.evaluate(() => window.__eoatlas!.pageXYOf(10, 20, 0));
  await page.mouse.move(at!.x, at!.y);
  await expect(plate(page).locator(".key-reading")).toHaveText(/^Under the cursor, \d\d:\d\d UTC 36 km\/h \(19 kn\) from the west$/);
  expect(seriousProblems()).toEqual([]);
});

test("with reduced motion the wind is still lines, and a paused globe stops drawing", async ({ page }) => {
  test.setTimeout(120_000);
  // openGlobe asks for reduced motion.
  await serveWind(page);
  await openGlobe(page);
  await windOn(page);
  await expect(canvas(page)).toHaveAttribute("data-form", "still", { timeout: 30_000 });
  await expect.poll(() => canvas(page).getAttribute("data-drawn").then(Number), { timeout: 20_000 }).toBeGreaterThan(200);
  await expect(plate(page)).toContainText("Still lines along the wind");
  expect(await quiet(page, 60_000)).toBe(true);
  expect(seriousProblems()).toEqual([]);
});

test("a file that fails says so on the plate with the drawer closed, and Try again keeps focus", async ({ page }) => {
  test.setTimeout(120_000);
  let fail = true;
  await page.route("**/data/feeds/wind.json", (route) => (fail ? route.fulfill({ status: 503, body: "" })
    : route.fulfill({ status: 200, contentType: "application/json", body: windFile })));
  await openGlobe(page);
  await windOn(page);
  await expect(plate(page).getByRole("status")).toHaveText("The wind forecast did not load.");
  await plate(page).getByRole("button", { name: "Wind at 10 m" }).click();
  const retry = page.locator("#drawer").getByRole("button", { name: "Try again" });
  fail = false;
  await retry.click();
  // Focus stays on the button while it loads, then goes to the switch.
  await expect(page.locator("#layer-wind")).toBeFocused();
  await expect(page.locator("#drawer").getByText("The wind forecast did not load.")).toHaveCount(0);
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await expect(plate(page).locator(".plate-when")).toHaveText(/^GFS forecast of /);
  expect(seriousProblems().filter((p) => !/503|wind forecast|wind file/i.test(p.text))).toEqual([]);
});

test("a time outside the forecast draws nothing and says what the forecast covers", async ({ page }) => {
  test.setTimeout(120_000);
  await serveWind(page);
  await openGlobe(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await windOn(page);
  await expect(canvas(page)).toHaveAttribute("data-form", "particles", { timeout: 30_000 });
  await page.getByRole("button", { name: "Clock", exact: true }).click();
  await page.getByRole("button", { name: "Back one day" }).click();
  const covers = `${hhmm(ISSUED)} UTC, ${day(ISSUED)} to ${hhmm(ISSUED + 18 * HOUR_MS)} UTC, ${day(ISSUED + 18 * HOUR_MS)}`;
  await expect(page.getByText(`Nothing at this time from wind forecasts, which cover ${covers}.`)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(canvas(page)).toHaveAttribute("data-form", "none");
  await expect(plate(page).locator(".plate-when")).toHaveText(`No wind for the clock's time: this forecast covers ${covers}.`);
  expect(await quiet(page, 60_000)).toBe(true);
  expect(seriousProblems()).toEqual([]);
});
