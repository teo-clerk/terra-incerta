// The site built with an ArcGIS key (playwright.key.config.ts): the close-up is asked at Esri's address for accounts
// with the key as its token, the page says so everywhere it said the opposite, and a key Esri refuses (expired, over
// its allowance, not for this site) leaves the mosaic on view and named. Esri is answered here, never asked.

import { expect, type Page, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { CORS, openGlobe, seriousProblems } from "../e2e/globe-helpers";

const KEY = "made-up_key.for-tests";
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
/** Of another size than ``PIXEL``, so it is not taken for the no-data picture. */
const TILE = Buffer.concat([PIXEL, Buffer.alloc(16)]);
/** Esri's own answer to a wrong key, read 2026-12-27: words, with status 200. */
const REFUSAL = { error: { code: 498, message: "Token Invalid.", details: ["The required authentication information is invalid. The token is either invalid or has expired."] } };

async function answerEsri(page: Page, refuse = false): Promise<URL[]> {
  const asked: URL[] = [];
  await page.route(/^https:\/\/[^/]*\.?arcgis(online)?\.com\//, (route) => {
    const url = new URL(route.request().url());
    asked.push(url);
    if (refuse) return route.fulfill({ json: REFUSAL, headers: CORS });
    return route.fulfill({ body: url.pathname.endsWith("/tile/19/0/0") ? PIXEL : TILE, contentType: "image/png", headers: CORS });
  });
  return asked;
}

const comeClose = (page: Page) => page.evaluate(() => window.__eoatlas!.lookFrom(2.17, 41.39, 2));
const credit = (page: Page) => page.locator(".credits").getByText(/Powered by Esri/);
const plate = (page: Page) => page.locator(".now-showing").first();
/** The close-up's row in the Layers drawer. */
async function openRow(page: Page) {
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  return page.locator(".drawer li").filter({ has: page.getByLabel(/Close-up detail/) }).first();
}

test("the close-up is asked with the key, at Esri's address for accounts only, credited and named", async ({ page }) => {
  const asked = await answerEsri(page);
  await openGlobe(page);
  await page.waitForLoadState("networkidle");
  expect(asked.map(String), "nothing asked of Esri from far up").toEqual([]);
  await comeClose(page);
  await expect(credit(page)).toBeVisible();
  await expect(plate(page)).toHaveAttribute("aria-label", /Close-up detail/);
  expect(asked.length).toBeGreaterThan(0);
  for (const url of asked) {
    expect(url.host).toBe("ibasemaps-api.arcgis.com");
    expect(url.pathname).toMatch(/^\/arcgis\/rest\/services\/World_Imagery\/MapServer\/tile\/\d+\/\d+\/\d+$/);
    expect([...url.searchParams]).toEqual([["token", KEY]]);
  }
  const row = await openRow(page);
  await expect(row).toContainText("with the key of an ArcGIS account");
  await expect(row).not.toContainText("which this site does not use");
  expect(seriousProblems()).toEqual([]);
});

test("a key Esri refuses leaves the mosaic on view, named as itself, and the row says the tiles fail", async ({ page }) => {
  const asked = await answerEsri(page, true);
  await openGlobe(page);
  await comeClose(page);
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  const row = await openRow(page);
  await expect(row).toContainText("Tiles are failing to load from this provider");
  await expect(plate(page)).toHaveAttribute("aria-label", /Sentinel-2/);
  await expect(credit(page)).toBeHidden();
  await page.getByRole("button", { name: "Data attribution" }).click();
  await expect(page.getByText(/EOxCloudless/).first(), "the mosaic's credit, one press away").toBeVisible();
  await expect(page.getByText(/Powered by Esri/)).toHaveCount(0);
  expect(asked.filter((u) => u.host !== "ibasemaps-api.arcgis.com").map(String), "the keyless address is not a way round a refusal").toEqual([]);
});

test("About says which address is asked, and that it is asked with a key", async ({ page }) => {
  await page.goto("/#/about");
  await expect(page.getByText(/asks Esri’s basemap service with the key of an ArcGIS account\./)).toBeVisible();
  await expect(page.getByText(/ibasemaps-api\.arcgis\.com.*with this site’s key, which is the same for every visitor/)).toBeVisible();
  await expect(page.getByText(/without an account or a key|server\.arcgisonline\.com/)).toHaveCount(0);
});

test("the built page lets in the address it asks, and not the other", () => {
  const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(readFileSync("dist-key/index.html", "utf8"))?.[1] ?? "";
  expect(csp.match(/https:\/\/ibasemaps-api\.arcgis\.com\/arcgis\/rest\/services\/World_Imagery\//g)).toHaveLength(2);
  expect(csp).not.toContain("arcgisonline.com");
  expect(csp).not.toContain(KEY);
});
