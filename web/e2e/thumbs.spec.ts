import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { LAYER_COUNT, openGlobe, seriousProblems } from "./globe-helpers";

// The Layers drawer's small pictures (docs/plans/2026-11-layer-picker.md, stage 1): every row shows one, pressing it
// works the row's switch, the landing page asks for none of them, the switches keep their exact names, and on a laptop
// the drawer shows no fewer whole rows than before the pictures (2 at 1232 x 640, measured 2026-11-28).

/** The rows written by hand rather than from the registry. */
const HAND_WRITTEN = ["sky", "wind", "ships", "aircraft", "gnss", "cameras"];
const TITLES = (JSON.parse(readFileSync("public/data/layers.json", "utf8")) as { layers: { title: string; part_of?: string | null }[] }).layers
  .filter((l) => !l.part_of).map((l) => l.title);
const LAPTOP = { width: 1232, height: 640 };
const ROWS_BEFORE = 2;

async function openLayers(page: Page) {
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await expect(page.locator("#drawer").getByLabel("Wind at 10 m", { exact: true })).toBeVisible({ timeout: 20_000 });
  // Measure only once the drawer's entrance has finished, or every length reads a little short.
  await expect.poll(() => page.evaluate(() => document.querySelector(".drawer")?.getAnimations().every((a) => a.playState === "finished"))).toBe(true);
}

test("the landing page asks for no row picture; the Layers drawer shows one, loaded, on every row", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/data/thumbs/")) asked.push(r.url()); });
  await openGlobe(page);
  await expect.poll(() => page.evaluate(() => window.__eoatlas?.tilesLoaded?.() ?? false), { timeout: 60_000 }).toBe(true);
  expect(asked).toEqual([]);

  await openLayers(page);
  const rows = page.locator("#drawer .layer-card");
  await expect(rows).toHaveCount(LAYER_COUNT + HAND_WRITTEN.length);
  // One pass inside the page, scrolling only the drawer, waiting on each picture's own load or error. Playwright's
  // scrollIntoViewIfNeeded waits for two frames with the same box, and the globe under SwiftShader draws about 2.5
  // frames a second, so 27 rows cost about 28 s at best and failed the 90 s budget on a slower day (3.1 s a row,
  // 28 Nov 2026). This pass does not wait on the globe's frame rate.
  const pictures = await page.locator("#drawer").evaluate(async (drawer) => {
    const loaded = (img: HTMLImageElement) => img.complete && img.naturalWidth > 0;
    const settle = (img: HTMLImageElement) => new Promise<boolean>((resolve) => {
      const timer = window.setTimeout(() => resolve(loaded(img)), 10_000);
      const done = () => { window.clearTimeout(timer); resolve(loaded(img)); };
      img.addEventListener("load", done, { once: true });
      img.addEventListener("error", done, { once: true });
      if (img.complete) done();
    });
    const results: { row: number; shown: boolean; src: string }[] = [];
    const cards = [...drawer.querySelectorAll<HTMLElement>(".layer-card")];
    for (const [row, card] of cards.entries()) {
      const img = card.querySelector<HTMLImageElement>(".layer-thumb img");
      if (!img) { results.push({ row, shown: false, src: "(no picture)" }); continue; }
      drawer.scrollTop += card.getBoundingClientRect().top - drawer.getBoundingClientRect().top - 48;
      results.push({ row, shown: await settle(img), src: img.getAttribute("src") ?? "" });
    }
    return results;
  });
  expect(pictures).toHaveLength(LAYER_COUNT + HAND_WRITTEN.length);
  expect(pictures.filter((p) => !p.shown)).toEqual([]);
  const site = new URL(page.url()).origin;
  expect(asked.filter((url) => new URL(url).origin !== site)).toEqual([]);
  expect(seriousProblems()).toEqual([]);
});

test("pressing a row's picture works its switch, and the picture adds nothing to the switch's name", async ({ page }) => {
  await openGlobe(page);
  await openLayers(page);
  const drawer = page.locator("#drawer");
  const sky = drawer.getByRole("checkbox", { name: "Stars and the Milky Way", exact: true });
  const picture = drawer.locator('label.layer-thumb[for="layer-sky"]');
  await picture.scrollIntoViewIfNeeded();
  await expect(sky).not.toBeChecked();
  await picture.click();
  await expect(sky).toBeChecked();
  await picture.click();
  await expect(sky).not.toBeChecked();
  // Every picture is hidden from a screen reader, which hears only the switch's title.
  const pictures = drawer.locator(".layer-thumb");
  await expect(pictures).toHaveCount(LAYER_COUNT + HAND_WRITTEN.length);
  await expect(drawer.locator('.layer-thumb:not([aria-hidden="true"])')).toHaveCount(0);
});

test("every registry row's switch keeps its exact title as its name", async ({ page }) => {
  await openGlobe(page);
  await openLayers(page);
  const drawer = page.locator("#drawer");
  for (const title of TITLES) {
    await expect(drawer.getByRole("checkbox", { name: title, exact: true })).toHaveCount(1);
  }
});

test("on a laptop the open drawer shows no fewer whole rows than before, and the credits stay in view under it", async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openGlobe(page);
  await openLayers(page);
  const seen = await page.evaluate(() => {
    const drawer = document.querySelector(".drawer");
    const credits = document.querySelector(".credits");
    if (!drawer || !credits) return null;
    drawer.scrollTop = 0;
    const box = drawer.getBoundingClientRect();
    // A row under the jump bar is not seen, so whole rows count from the bar's bottom.
    const under = drawer.querySelector(".layer-jumps")?.getBoundingClientRect().bottom ?? box.top;
    const whole = [...drawer.querySelectorAll(".layer-card")]
      .filter((c) => { const r = c.getBoundingClientRect(); return r.top >= under - 1 && r.bottom <= box.bottom + 1; }).length;
    const column = document.querySelector(".hud-top")?.getBoundingClientRect();
    const line = credits.getBoundingClientRect();
    return { whole, columnBottom: column?.bottom ?? Infinity, creditsTop: line.top, creditsBottom: line.bottom, creditsHeight: line.height };
  });
  expect(seen).not.toBeNull();
  expect(seen!.whole).toBeGreaterThanOrEqual(ROWS_BEFORE);
  // The credits are on screen, whole, and below the drawer's column, not under it.
  expect(seen!.creditsHeight).toBeGreaterThan(0);
  expect(seen!.creditsBottom).toBeLessThanOrEqual(LAPTOP.height);
  expect(seen!.columnBottom).toBeLessThanOrEqual(seen!.creditsTop);
});
