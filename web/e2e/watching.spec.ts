import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { allowMs, HOUR_MS, isoSecond, NOW_MS, openGlobe, seriousProblems } from "./globe-helpers";

// "What is watching this place?" (fusion phase 3, stage 5): closed, the point card fetches no catalogue; opened, it
// fetches the catalogue from this site only, says how many Galileo satellites are overhead with a sky plot, and lists
// the passes to see with the eye, each opening its object's card.

type FeedFile = { true_at: string; generated: string; records: { epoch: number[] } };
const file = JSON.parse(readFileSync("public/data/feeds/catalogue.json", "utf8")) as FeedFile;
const shift = NOW_MS - 2 * HOUR_MS - Date.parse(file.true_at);
const CATALOGUE = { ...file, generated: isoSecond(NOW_MS - HOUR_MS), true_at: isoSecond(Date.parse(file.true_at) + shift), records: { ...file.records, epoch: file.records.epoch.map((e) => e + shift) } };

async function serve(page: Page): Promise<string[]> {
  const asked: string[] = [];
  page.on("request", (r) => { if (/\/data\/feeds\//.test(r.url())) asked.push(new URL(r.url()).pathname); });
  await page.route("**/data/feeds/*.json", (route) => route.fulfill({ json: CATALOGUE }));
  return asked;
}

test("a point's card says what is watching it only when asked: Galileo overhead with a sky plot, and tonight's passes", async ({ page }) => {
  allowMs(150_000);
  const asked = await serve(page);
  await openGlobe(page, "/#/?lat=41.9&lon=12.5&name=Rome");
  const opened = page.getByRole("complementary");
  await expect(opened).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(1500);
  expect(asked, "nothing fetched while the section is closed").toEqual([]);

  // The clock runs a minute each second, and a pass leaves the list as it sets: the first listed is always the next to
  // go, and on a slow runner it went before it could be pressed. Held still from before the list is made, it keeps it.
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await opened.getByText("What is watching this place?").click();
  // At once, and from geometry alone: the weather satellites staring at Rome, highest first.
  const staring = opened.getByRole("list", { name: "Geostationary satellites above this place’s horizon" }).getByRole("listitem");
  await expect(staring.first()).toHaveText("Meteosat-12, above 0°: 40° up in the south-south-west, so it sees this place 50° off the vertical; every 10 minutes in Meteosat’s row for Europe and Africa.");
  await expect(staring.nth(1)).toHaveText("Meteosat-9, above 45.5° E: 31° up in the south-east, so it sees this place 59° off the vertical; every 15 minutes in Meteosat’s row for the Indian Ocean.");
  await expect(staring).toHaveCount(2);
  await expect(opened.getByText(/\d+ of Europe’s Galileo satellites (is|are) more than 10° above/)).toBeVisible({ timeout: 60_000 });
  expect(asked).toEqual(["/data/feeds/catalogue.json"]);
  await expect(opened.getByRole("img", { name: /Sky plot at \d\d:\d\d UTC: \d+ Galileo, \d+ GPS, \d+ GLONASS, \d+ BeiDou above the horizon\./ })).toBeVisible();
  const galileo = Number(/(\d+) of Europe/.exec((await opened.getByText(/of Europe’s Galileo/).textContent()) ?? "")![1]);
  expect(galileo).toBeGreaterThanOrEqual(4);

  const status = opened.getByRole("status").filter({ hasText: /pass(es)? to see with the eye in the next day|No satellite in the list/ });
  await expect(status).toBeAttached({ timeout: 90_000 });
  const passes = opened.getByRole("list", { name: "Passes to see with the eye" }).getByRole("button");
  if (await passes.count() > 0) {
    const word = "(north|east|south|west)(-(north|east|south|west)){0,2}";
    await expect(passes.first()).toContainText(new RegExp(`\\d\\d:\\d\\d to \\d\\d:\\d\\d UTC, from the ${word} to the ${word}, highest \\d+° in the ${word}`));
    const name = (await passes.first().locator(".sat-name").textContent())!;
    await passes.filter({ has: page.locator(".sat-name", { hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) }) }).first().click();
    await expect(page.getByRole("complementary", { name })).toBeVisible();
  }
  expect(seriousProblems()).toEqual([]);
});
