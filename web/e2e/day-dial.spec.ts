import { expect, test, type Page } from "@playwright/test";
import { openGlobe } from "./globe-helpers";

// The day's dial in the clock's popover: one turn is 24 hours. It turns under the pointer (through midnight into the
// next day), goes to a time pressed on its ring, and answers the keyboard as a slider without stepping the globe's day.

const clockMs = (page: Page) => page.evaluate(() => window.__eoatlas!.clockMs());
const minutes = (ms: number) => Math.floor(ms / 60_000) % 1440;

async function openDial(page: Page) {
  await openGlobe(page);
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await page.getByRole("button", { name: "Clock", exact: true }).click();
  // Inside the span the clock can show, whichever day the committed orbit data ends on.
  await page.getByRole("button", { name: "Back one day" }).click();
  await page.getByRole("button", { name: "Back one day" }).click();
  const dial = page.getByRole("slider", { name: "Time of day" });
  await expect(dial).toBeVisible();
  const box = (await dial.boundingBox())!;
  const at = (hours: number, radius: number) => {
    const a = (hours / 24) * 2 * Math.PI;
    return { x: box.x + box.width / 2 + radius * Math.sin(a), y: box.y + box.height / 2 - radius * Math.cos(a) };
  };
  return { dial, at };
}

test("a press on the ring goes to that time of the same day, and the dial says it", async ({ page }) => {
  const { dial, at } = await openDial(page);
  const day = Math.floor((await clockMs(page)) / 86_400_000);
  const six = at(6, 68);
  await page.mouse.click(six.x, six.y);
  await expect.poll(async () => Math.abs(minutes(await clockMs(page)) - 360)).toBeLessThanOrEqual(5);
  expect(Math.floor((await clockMs(page)) / 86_400_000)).toBe(day);
  await expect(dial).toHaveAttribute("aria-valuetext", /^0[56]:\d\d UTC, \d+ \w+ \d{4}$/);
});

test("turning the knob past midnight goes into the next day", async ({ page }) => {
  const { at } = await openDial(page);
  const evening = at(22, 68);
  await page.mouse.click(evening.x, evening.y);
  const before = await clockMs(page);
  // Four hours clockwise, by the knob: from ten o'clock at night to two in the morning.
  const from = at(22, 40);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (const h of [22.7, 23.4, 0.1, 0.8, 1.4, 2]) { const p = at(h, 40); await page.mouse.move(p.x, p.y); }
  await page.mouse.up();
  const turned = (await clockMs(page)) - before;
  expect(turned / 3_600_000).toBeGreaterThan(3.7);
  expect(turned / 3_600_000).toBeLessThan(4.3);
  // Let go, it no longer follows the pointer.
  const after = at(9, 40);
  await page.mouse.move(after.x, after.y);
  expect((await clockMs(page)) - before).toBe(turned);
});

test("the keyboard moves it by a minute and by an hour, and Page Up does not also step the day", async ({ page }) => {
  const { dial } = await openDial(page);
  await dial.focus();
  await page.keyboard.press("Home");
  await expect.poll(async () => minutes(await clockMs(page))).toBe(0);
  const start = await clockMs(page);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("PageUp");
  await expect.poll(async () => (await clockMs(page)) - start).toBe(61 * 60_000);
  await expect(dial).toHaveAttribute("aria-valuenow", "61");
  await page.keyboard.press("Escape");
  await expect(dial).toBeHidden();
  await expect(page.getByRole("button", { name: "Clock", exact: true })).toBeFocused();
});
