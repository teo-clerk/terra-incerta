import { expect, test, type Page } from "@playwright/test";
import { card, openGlobe, seriousProblems } from "./globe-helpers";

// The satellite story (fusion phase 6, stage 4): "Ride one orbit" on a satellite's card closes the card and sweeps the
// clock through one whole orbit from the clock's time at the press, about 300 times faster than real time, the strips
// painted beneath; then the minutes around its next pass over the card's place. The clock follows the story's own
// time, so the story's pause holds it, and the clock's own play cannot move it. Reduced motion (the tests' default)
// keeps the camera still; allowed, the camera rides the satellite and lets go for the next chapter.

const S2C = 60989;
const story = (page: Page) => page.evaluate(() => window.__eoatlas!.story());
const clockMs = (page: Page) => page.evaluate(() => window.__eoatlas!.clockMs());
const panel = (page: Page) => page.getByRole("region", { name: "Story: Sentinel-2C" });
const sample = (page: Page) => page.evaluate(() => {
  const s = window.__eoatlas!.story()!;
  return { index: s.index, elapsed: s.elapsedSec, playing: s.playing, at: window.__eoatlas!.clockMs() };
});

async function rideOrbit(page: Page, { motion = false } = {}): Promise<number> {
  await openGlobe(page, `/#/?sat=${S2C}`);
  // The helper asks for reduced motion; the page follows a change at once.
  if (motion) await page.emulateMedia({ reducedMotion: "no-preference" });
  const opened = card(page, "Sentinel-2C");
  await expect(opened.getByRole("button", { name: "Ride one orbit" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Pause the clock" }).click();
  const start = await clockMs(page);
  await opened.getByRole("button", { name: "Ride one orbit" }).click();
  await expect(panel(page)).toBeVisible();
  await expect.poll(async () => (await story(page))?.phase, { timeout: 30_000 }).toBe("ready");
  return start;
}

test("one orbit sweeps the clock with the story's own time, strips painted, then its next pass over the card's place", async ({ page }) => {
  const start = await rideOrbit(page);
  // The card closed: an open card would end the story.
  await expect(page.getByRole("button", { name: "Ride one orbit" })).toHaveCount(0);
  const s = (await story(page))!;
  expect(s.chapters[0]).toBe("One orbit");
  expect(s.chapters[1]).toMatch(/^(Next over|Passes over|Over) ESA ESRIN, Frascati/);
  const p = panel(page);
  await expect(p).toContainText(/round one whole orbit, (behind the Earth and back, )?\d+ km up: 10\d minutes in 20 seconds, the clock 3\d\d times faster/);
  await expect(p).toContainText("Forecast");
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.shown().paint)).toBe(true);

  // Two moments in the chapter's hold: the clock moved about 300 seconds for each of the story's.
  await expect.poll(async () => (await sample(page)).elapsed, { timeout: 20_000 }).toBeGreaterThan(1);
  const a = await sample(page);
  await expect.poll(async () => (await sample(page)).elapsed, { timeout: 20_000 }).toBeGreaterThan(a.elapsed + 1.5);
  const b = await sample(page);
  expect(a.index).toBe(0);
  expect(b.index).toBe(0);
  expect(a.at).toBeGreaterThan(start);
  const rate = (b.at - a.at) / 1000 / (b.elapsed - a.elapsed);
  expect(rate).toBeGreaterThan(280);
  expect(rate).toBeLessThan(330);

  // Paused, it holds, even against the clock's own play.
  await p.getByRole("button", { name: "Pause the story" }).click();
  const held = await clockMs(page);
  await page.getByRole("button", { name: "Run the clock" }).click();
  await page.waitForTimeout(1200);
  expect(Math.abs((await clockMs(page)) - held)).toBeLessThanOrEqual(1);

  // The next pass, in the card's words, the camera over the place.
  await page.evaluate(() => window.__eoatlas!.storyAct({ type: "chapter", index: 1 }));
  await expect(p).toContainText(/next images .+ at \d\d:\d\d UTC on|No daylight pass over this place|not known/);
  expect((await story(page))!.pose).not.toBeNull();

  // Ended, the clock is back where the visitor left it, and the strips go with the story.
  await page.keyboard.press("Escape");
  await expect(p).toBeHidden();
  // Within a millisecond: the clock's own dates round.
  await expect.poll(async () => Math.abs((await clockMs(page)) - start)).toBeLessThanOrEqual(1);
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.shown().paint)).toBe(false);
  expect(seriousProblems()).toEqual([]);
});

test("with motion allowed the camera rides the satellite, and lets go of it for the next chapter", async ({ page }) => {
  await rideOrbit(page, { motion: true });
  await expect(panel(page)).toContainText("The camera rides Sentinel-2C");
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.trackedId())).toBe(`sat-${S2C}`);
  // Entered while paused, the next chapter is a cut: the camera is at its pose at once, the ride let go.
  await panel(page).getByRole("button", { name: "Pause the story" }).click();
  await page.evaluate(() => window.__eoatlas!.storyAct({ type: "chapter", index: 1 }));
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.trackedId())).toBeNull();
  const pose = (await story(page))!.pose!;
  await expect.poll(async () => Math.abs((await page.evaluate(() => window.__eoatlas!.cameraHeightKm())) - pose.alt / 1000)).toBeLessThan(pose.alt / 1000 * 0.05);
  // Back to the ride, then ended: the camera is let go.
  await page.evaluate(() => window.__eoatlas!.storyAct({ type: "chapter", index: 0 }));
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.trackedId())).toBe(`sat-${S2C}`);
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.trackedId())).toBeNull();
  expect(seriousProblems()).toEqual([]);
});

test("with a drawer open beside the card on a wide screen, the story still starts: the drawer closes with the card", async ({ page }) => {
  await openGlobe(page, `/#/?sat=${S2C}`);
  const opened = card(page, "Sentinel-2C");
  await expect(opened.getByRole("button", { name: "Ride one orbit" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await expect(page.locator("#drawer")).toBeVisible();
  await opened.getByRole("button", { name: "Ride one orbit" }).click();
  await expect.poll(async () => (await story(page))?.phase, { timeout: 30_000 }).toBe("ready");
  await expect(page.locator("#drawer")).toHaveCount(0);
  await page.waitForTimeout(500);
  await expect(panel(page)).toBeVisible();
});

test("a retired satellite offers no orbit to ride; it images nothing", async ({ page }) => {
  await openGlobe(page, "/#/?sat=39634");
  await expect(card(page, "Sentinel-1A")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Ride one orbit" })).toHaveCount(0);
});

test("a satellite with no strip offers no orbit to ride", async ({ page }) => {
  await openGlobe(page, "/#/?sat=46984");
  await expect(card(page, "Sentinel-6A Michael Freilich")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Ride along" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ride one orbit" })).toHaveCount(0);
});
