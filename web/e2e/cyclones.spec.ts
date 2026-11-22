import { expect, test, type Page } from "@playwright/test";
import { card, HOUR_MS, isoSecond, NOW_MS, openGlobe, seriousProblems } from "./globe-helpers";

// Cyclone forecasts (fusion phase 4, stage 4): nothing at landing; the Events drawer, a storm's card or a link fetches
// GDACS's file once from this site; a cyclone that is an EONET storm is told in that storm's card; one that is none has
// a mark and a card of its own; a file with a link that is not https is refused whole.

const SIX_H = 6 * HOUR_MS;
const ISSUED = Math.floor((NOW_MS - SIX_H) / SIX_H) * SIX_H;
const pt = (dh: number, lon: number, lat: number, cls = "TS") => ({ at: isoSecond(ISSUED + dh * HOUR_MS), lon, lat, class: cls });
const cyclone = (id: string, name: string, lon: number, lat: number) => ({
  id, name, title: `Tropical Cyclone ${name}`, alert: "orange", countries: "Testland", agency: "JTWC", lat, lon, max_wind_kmh: 150,
  severity: null, issued: isoSecond(ISSUED),
  track: [pt(-48, lon + 4, lat - 2, "TD"), pt(-24, lon + 2, lat - 1), pt(0, lon, lat)],
  forecast: [pt(24, lon - 2, lat + 1), pt(48, lon - 4, lat + 2, "HU")],
  cone: [[[[lon, lat], [lon - 5, lat + 3], [lon - 3, lat + 0.5], [lon, lat]]]],
  report: `https://www.gdacs.org/report.aspx?eventid=${id.slice(6)}&episodeid=1&eventtype=TC`,
});
// The first is the fixture's Typhoon Testa (its latest report at 135° E, 15° N); the second is on no event.
const TESTA = cyclone("gdacs-9001", "TESTA-26", 134.0, 15.5);
const LONELY = cyclone("gdacs-9002", "LONELY-26", 70.0, -15.0);
const FILE = {
  feed: "cyclones-gdacs", version: 1, generated: isoSecond(NOW_MS - HOUR_MS), true_at: isoSecond(ISSUED), source: "GDACS tropical cyclones",
  licence: "GDACS terms of use", attribution: "Tropical cyclone alerts and tracks: GDACS; automatic, not reviewed by people", partial: [], records: [TESTA, LONELY],
};

async function serve(page: Page, body: object = FILE): Promise<string[]> {
  const asked: string[] = [];
  await page.route("**/data/feeds/cyclones-gdacs.json", (route) => { asked.push(route.request().url()); return route.fulfill({ json: body }); });
  return asked;
}

test("the Events drawer fetches the cyclones once and opens one that is no EONET storm", async ({ page }) => {
  const asked = await serve(page);
  await openGlobe(page);
  expect(asked).toEqual([]);
  await page.getByRole("button", { name: "Events", exact: true }).click();
  const drawer = page.locator("#drawer");
  await expect(drawer.getByRole("status").filter({ hasText: "2 at the clock's time, 1 of them storms listed above" })).toBeAttached({ timeout: 30_000 });
  await drawer.getByRole("button", { name: /Lonely/ }).click();
  const opened = card(page, "Lonely");
  await expect(opened).toBeVisible();
  await expect(opened).toContainText("Tropical cyclone · GDACS");
  await expect(opened).toContainText("Forecast issued");
  await expect(opened).toContainText("about two times in three");
  await expect(opened).toContainText("not reviewed by people");
  expect(page.url()).toContain("#/?cyclone=gdacs-9002");
  expect(asked).toHaveLength(1);
  expect(seriousProblems()).toEqual([]);
});

test("a storm's card tells the forecast of the cyclone it is", async ({ page }) => {
  await serve(page);
  await openGlobe(page, "/#/?event=eonet-EONET_9001");
  const storm = card(page, "Typhoon Testa");
  await expect(storm).toBeVisible({ timeout: 30_000 });
  const section = storm.getByRole("region", { name: "Forecast track" });
  await expect(section).toContainText("Forecast issued", { timeout: 30_000 });
  await expect(section).toContainText("by JTWC");
});

test("a link to a cyclone opens its card once the file has answered", async ({ page }) => {
  await serve(page);
  await openGlobe(page, "/#/?cyclone=gdacs-9002");
  await expect(card(page, "Lonely")).toBeVisible({ timeout: 30_000 });
});

test("a cyclones file with a report link that is not https is refused whole, and says so", async ({ page }) => {
  await serve(page, { ...FILE, records: [TESTA, { ...LONELY, report: "javascript:alert(1)" }] });
  await openGlobe(page);
  await page.getByRole("button", { name: "Events", exact: true }).click();
  // NHC's file (the committed sample) still loads: GDACS's is named as missing rather than the family failing.
  await expect(page.locator("#drawer").getByRole("status").filter({ hasText: "Not loaded: GDACS." })).toBeAttached({ timeout: 30_000 });
  await page.route("**/data/feeds/cyclones-nhc.json", (route) => route.fulfill({ status: 503, body: "" }));
  await page.reload();
  await page.getByRole("button", { name: "Events", exact: true }).click();
  await expect(page.locator("#drawer").getByRole("status").filter({ hasText: "The cyclone forecasts did not load" })).toBeAttached({ timeout: 30_000 });
});

const NHC_FILE = (records: object[], trueAt = ISSUED) => ({
  feed: "cyclones-nhc", version: 1, generated: isoSecond(NOW_MS - HOUR_MS), true_at: isoSecond(trueAt), source: "NOAA NHC",
  licence: "Public domain", attribution: "Tropical cyclone forecasts: NOAA/NWS National Hurricane Center", partial: [], records,
});

test("NHC's forecast of a storm replaces GDACS's, and its card says whose it is", async ({ page }) => {
  await serve(page);
  const nhcTesta = { ...TESTA, id: "nhc-al092026", name: "Testa", title: null, alert: null, countries: null, agency: "NHC",
    report: "https://www.nhc.noaa.gov/text/MIATCMAT4.shtml" };
  await page.route("**/data/feeds/cyclones-nhc.json", (route) => route.fulfill({ json: NHC_FILE([nhcTesta]) }));
  await openGlobe(page, "/#/?event=eonet-EONET_9001");
  const section = card(page, "Typhoon Testa").getByRole("region", { name: "Forecast track" });
  await expect(section).toContainText("by NHC", { timeout: 30_000 });
  await expect(section).toContainText("National Hurricane Center");
});

test("with no storm at NHC the drawer says so, and a file that fails leaves the other's cyclones", async ({ page }) => {
  await serve(page);
  const quiet = Date.UTC(2026, 10, 22, 14, 41);
  await page.route("**/data/feeds/cyclones-nhc.json", (route) => route.fulfill({ json: NHC_FILE([], quiet) }));
  await openGlobe(page);
  await page.getByRole("button", { name: "Events", exact: true }).click();
  const status = page.locator("#drawer").getByRole("status");
  await expect(status.filter({ hasText: "No active cyclone in the Atlantic or the eastern and central Pacific, as of 14:41 UTC on 22 Nov 2026 (NHC)" })).toBeAttached({ timeout: 30_000 });

  await page.unroute("**/data/feeds/cyclones-nhc.json");
  await page.route("**/data/feeds/cyclones-nhc.json", (route) => route.fulfill({ status: 503, body: "" }));
  await page.reload();
  await page.getByRole("button", { name: "Events", exact: true }).click();
  await expect(status.filter({ hasText: "2 at the clock's time" }).filter({ hasText: "Not loaded: NHC." })).toBeAttached({ timeout: 30_000 });
});

test("an NHC file that lost a storm says so and never says the ocean is quiet", async ({ page }) => {
  await serve(page);
  const lost = { ...NHC_FILE([]), partial: ["the storm Milton (its advisory could not be read)"] };
  await page.route("**/data/feeds/cyclones-nhc.json", (route) => route.fulfill({ json: lost }));
  await openGlobe(page);
  await page.getByRole("button", { name: "Events", exact: true }).click();
  const status = page.locator("#drawer").getByRole("status").filter({ hasText: "Missing from NHC's file: the storm Milton (its advisory could not be read)." });
  await expect(status).toBeAttached({ timeout: 30_000 });
  await expect(status).not.toContainText("No active cyclone");
});
