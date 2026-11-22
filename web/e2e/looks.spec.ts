import { expect, test, type Page } from "@playwright/test";
import { openGlobe, seriousProblems } from "./globe-helpers";

// The sensor looks (phase 2 of the fusion): full-screen styles over the globe's picture, on the number keys. Each
// says it is a styled picture, and under reduced motion it stands still.

type Rgb = [number, number, number];
/** Points on the near side of the home view (ESRIN), day or night. */
const POINTS: [number, number][] = [[12.67, 41.83], [20, 15], [5, 0], [35, 30], [0, 52], [25, -10]];
const rows = (page: Page) => page.evaluate((points) =>
  points.flatMap(([lon, lat]) => window.__eoatlas!.pixelRow(lon, lat, 48) ?? []), POINTS) as Promise<Rgb[]>;
const spread = ([r, g, b]: Rgb) => Math.max(r, g, b) - Math.min(r, g, b);
const plate = (page: Page) => page.locator(".look-plate");

/** Pauses the clock and waits until two reads of the picture agree, so the tiles have loaded. */
async function stillGlobe(page: Page) {
  await page.getByRole("button", { name: "Pause the clock" }).click();
  let last = "";
  await expect.poll(async () => {
    const now = JSON.stringify(await rows(page));
    const same = now === last;
    last = now;
    return same;
  }, { intervals: [1000, 1000, 2000], timeout: 45_000 }).toBe(true);
}

test("a number key turns a look on, its plate says it is a styled picture, and 0 turns it off", async ({ page }) => {
  await openGlobe(page);
  await stillGlobe(page);
  const before = await rows(page);
  expect(before.length).toBeGreaterThan(100);
  expect(before.some((p) => spread(p) > 12)).toBe(true);

  await page.getByRole("application").focus();
  await page.keyboard.press("1");
  await expect(plate(page)).toHaveText(/^Styled picture: a thermal camera's look, its colours made from brightness, not temperature\. Press 0/);
  // No key is drawn on the landing globe, so the plate does not talk about one.
  await expect(plate(page)).not.toContainText("keys");
  // The thermal look is grey: every channel equal (to rounding).
  expect((await rows(page)).every((p) => spread(p) <= 2)).toBe(true);

  await page.keyboard.press("3");
  await expect(plate(page)).toContainText("cathode-ray");
  await page.keyboard.press("0");
  await expect(plate(page)).toHaveCount(0);
  expect(await rows(page)).toEqual(before);
  expect(seriousProblems()).toEqual([]);
});

test("under reduced motion a look stands still; with motion allowed its grain moves", async ({ page }) => {
  await openGlobe(page);
  await stillGlobe(page);
  await page.getByRole("application").focus();
  await page.keyboard.press("2");
  await expect(plate(page)).toContainText("night-vision");
  const first = await rows(page);
  await page.waitForTimeout(800);
  expect(await rows(page)).toEqual(first);

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.waitForTimeout(300);
  const moving = await rows(page);
  await page.waitForTimeout(800);
  expect(await rows(page)).not.toEqual(moving);
});
