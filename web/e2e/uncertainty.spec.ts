import { expect, test } from "@playwright/test";
import { allowMs, openGlobe, seriousProblems } from "./globe-helpers";

// The uncertainty band (fusion phase 3, stage 4): a curated satellite's measured error, drawn along its path ahead of
// and behind the dot, as long as the card says.

const band = (page: import("@playwright/test").Page, norad: number) => page.evaluate((n) => window.__eoatlas!.band(n), norad);

test("an open satellite's band reaches as far ahead and behind as the error its card states, and goes with the card", async ({ page }) => {
  allowMs(120_000);
  await openGlobe(page, "/#/?sat=60989");
  const opened = page.getByRole("complementary");
  await expect(opened).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await opened.getByText("How sure").click();
  const sentence = opened.getByText(/within about \d+ km of where it is drawn: the pale band along its path/);
  await expect(sentence).toBeVisible();
  const statedKm = Number(/within about (\d+) km/.exec((await sentence.textContent()) ?? "")![1]);
  await expect.poll(() => band(page, 60989).then((b) => b?.shown ?? false), { timeout: 30_000 }).toBe(true);
  const { lengthKm } = (await band(page, 60989))!;
  // Half the band either side; the card rounds to a kilometre (and says 1 below it).
  expect(Math.abs(lengthKm / 2 - statedKm)).toBeLessThanOrEqual(statedKm <= 1 ? 1 : 0.6);

  await opened.getByRole("button", { name: /close/i }).click();
  await expect(opened).toHaveCount(0);
  await expect.poll(() => band(page, 60989).then((b) => b?.shown ?? true), { timeout: 30_000 }).toBe(false);
  expect(seriousProblems()).toEqual([]);
});
