import { expect, test } from "@playwright/test";
import { openGlobe } from "./globe-helpers";

// What the landing page costs (fusion phase 4, stage 0): phase 3 grew it through static imports without a test noticing,
// so every family that phase 4 adds must be a lazy chunk. The landing page fetches no feed file and no family's code
// (the catalogue, launches, fires, cyclones), and its own JavaScript stays within a budget a little above the 4,323 kB
// measured at 9655863 (Cesium's workers and assets, fetched from /cesium/, are not counted).

const APP_JS_BUDGET_BYTES = 4_350 * 1024;
const FAMILY_CHUNK = /\/assets\/(loadCatalogue|launches|fires|perimeters|cyclones)[\w-]*\.js$/;

test("the landing page fetches no feed and no family's code, and its JavaScript stays within its budget", async ({ page }) => {
  const own: { path: string; bytes: number }[] = [];
  page.on("response", async (r) => {
    const url = new URL(r.url());
    if (url.origin !== "http://127.0.0.1:4173") return;
    const bytes = await r.body().then((b) => b.length, () => 0);
    own.push({ path: url.pathname, bytes });
  });
  await openGlobe(page);
  // The landing page settles: the globe drawn, the events and the curated satellites in.
  await page.waitForLoadState("networkidle");

  const paths = own.map((r) => r.path);
  expect(paths.filter((p) => p.includes("/data/feeds/")), "no feed file at landing").toEqual([]);
  expect(paths.filter((p) => FAMILY_CHUNK.test(p)), "no family's code at landing").toEqual([]);
  const appJs = own.filter((r) => r.path.endsWith(".js") && !r.path.includes("/cesium/"));
  const total = appJs.reduce((sum, r) => sum + r.bytes, 0);
  // The measured size rides in the report, so each phase can say how much room is left.
  test.info().annotations.push({ type: "app JavaScript bytes", description: String(total) });
  expect(total, `app JavaScript ${Math.round(total / 1024)} kB`).toBeLessThanOrEqual(APP_JS_BUDGET_BYTES);
});
