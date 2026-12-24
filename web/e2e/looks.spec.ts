import { expect, test, type Page } from "@playwright/test";
import { openGlobe, seriousProblems } from "./globe-helpers";

// Console mode and its sensor looks (phase 2 of the fusion): a header switch shows a heads-up display, and the looks
// are full-screen styles over the globe's picture, on the number keys and in the display. Each says it is a styled
// picture, and under reduced motion it stands still. Calm mode has none of it.

type Rgb = [number, number, number];

/** The whole canvas, rendered for the purpose and shrunk to 96 × 60: day or night, the near side always has colour
 * somewhere (land and sea by day, city lights by night). pixelRow renders the frame; the drawing buffer is readable
 * in the task that rendered it. */
function frameIn(): Rgb[] {
  window.__eoatlas!.pixelRow(12.67, 41.83, 1);
  const source = document.querySelector<HTMLCanvasElement>(".globe canvas")!;
  const small = document.createElement("canvas");
  small.width = 96; small.height = 60;
  const ctx = small.getContext("2d")!;
  ctx.drawImage(source, 0, 0, 96, 60);
  const d = ctx.getImageData(0, 0, 96, 60).data;
  return Array.from({ length: 96 * 60 }, (_, i) => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]] as Rgb);
}
const frame = (page: Page) => page.evaluate(frameIn);
/** How long the globe is given to stand still (stillGlobe). */
// Hosted runners differ by half in speed, and the fastest needed most of 150 s.
const STILL_WAIT_MS = process.env.CI ? 300_000 : 150_000;
const lit = (pixels: Rgb[]) => pixels.filter((p) => Math.max(...p) > 24).length;

/** Full-resolution rows at points on the near side of the home view: fine grain survives here, not in the shrunk frame. */
function rowsIn(): string {
  const points = [[12.67, 41.83], [20, 15], [35, 30]];
  return JSON.stringify(points.map(([lon, lat]) => window.__eoatlas!.pixelRow(lon, lat, 48)));
}
const spread = ([r, g, b]: Rgb) => Math.max(r, g, b) - Math.min(r, g, b);
const plate = (page: Page) => page.locator(".look-plate");
const modeSwitch = (page: Page) => page.getByRole("button", { name: "Console", exact: true });
const hud = (page: Page) => page.getByRole("region", { name: "Console" });

async function consoleOn(page: Page) {
  await modeSwitch(page).click();
  await expect(modeSwitch(page)).toHaveAttribute("aria-pressed", "true");
}

/** Lets the page run ``n`` animation frames: a media change is heard, and React's effects run, between frames. */
const frames = (page: Page, n: number) => page.evaluate((count) => new Promise<void>((done) => {
  let left = count;
  const step = () => (--left <= 0 ? done() : requestAnimationFrame(step));
  requestAnimationFrame(step);
}), n);

/** The looks' stages Cesium has switched on. */
const stages = (page: Page) => page.evaluate(() => window.__eoatlas!.lookStages());

/** Whether two frames drawn ``gapMs`` apart within one task agree. No tile can arrive inside a task, so only the look
 * itself (its time) can make them differ. */
const sameAcross = (page: Page, gapMs: number) => page.evaluate(`(() => {
  const read = ${rowsIn.toString()};
  read();
  const first = read();
  const until = performance.now() + ${gapMs};
  while (performance.now() < until) { /* hold the task, so nothing else runs */ }
  return read() === first;
})()`) as Promise<boolean>;

/** Pauses the clock and waits until the globe's tiles have loaded and two reads agree. Not "how much is lit": the
 * landing globe shows today's lighting, and in the evening (UTC) the home view is mostly night, a fifth of the frame
 * bright or less, so that test failed at those hours. A floor still tells a drawn Earth from a blank canvas. */
async function stillGlobe(page: Page) {
  await page.getByRole("button", { name: "Pause the clock" }).click();
  let last = "";
  let seen = { loaded: false, lit: 0, same: false };
  // Alone it settles in about 20 s; in a full run some eleven software-rendered browsers share the machine and the
  // tiles take far longer, so the wait is patient, and says which condition never held if it gives up.
  try {
    await expect.poll(async () => {
      const pixels = await frame(page);
      const now = JSON.stringify(pixels);
      seen = { loaded: await page.evaluate(() => window.__eoatlas!.tilesLoaded()), lit: lit(pixels), same: now === last };
      last = now;
      return seen.same && seen.loaded && seen.lit > (96 * 60) / 50;
    }, { intervals: [1000, 1000, 2000], timeout: STILL_WAIT_MS }).toBe(true);
  } catch {
    throw new Error(`The globe never stood still: tiles loaded ${seen.loaded}, ${seen.lit} of ${96 * 60} pixels lit, two reads alike ${seen.same}.`);
  }
}

test("a number key turns a look on, its plate says it is a styled picture, and 0 turns it off", async ({ page }) => {
  test.setTimeout(150_000 + STILL_WAIT_MS);
  await openGlobe(page);
  await consoleOn(page);
  await stillGlobe(page);
  const before = await frame(page);
  expect(before.length).toBe(96 * 60);
  expect(before.some((p) => spread(p) > 12)).toBe(true);

  await page.getByRole("application").focus();
  await page.keyboard.press("1");
  await expect(plate(page)).toHaveText(/^Styled picture: a thermal camera's look, its colours made from brightness, not temperature\. For heat measured by VIIRS, press 5\. Press 0/);
  // No key is drawn on the landing globe, so the plate does not talk about one.
  await expect(plate(page)).not.toContainText("keys");
  expect(await stages(page)).toEqual(["look_thermal"]);
  // The thermal look is grey: every channel equal (to rounding).
  expect((await frame(page)).every((p) => spread(p) <= 2)).toBe(true);

  await page.keyboard.press("3");
  await expect(plate(page)).toContainText("cathode-ray");
  expect(await stages(page)).toEqual(["look_crt"]);
  await page.keyboard.press("0");
  await expect(plate(page)).toHaveCount(0);
  expect(await stages(page)).toEqual([]);
  // Colour is back (tiles may still be arriving, so the picture is not compared pixel for pixel with the one before).
  expect((await frame(page)).some((p) => spread(p) > 12)).toBe(true);
  expect(seriousProblems()).toEqual([]);
});

test("under reduced motion a look stands still; with motion allowed its grain moves", async ({ page }) => {
  // Each check renders several frames in a software renderer and holds the page's thread while it does.
  test.setTimeout((process.env.CI ? 360_000 : 180_000) + STILL_WAIT_MS);
  await openGlobe(page);
  await stillGlobe(page);
  await consoleOn(page);
  await page.getByRole("application").focus();
  await page.keyboard.press("2");
  await expect(plate(page)).toContainText("night-vision");
  // Polled: each read draws a frame, and Cesium uploads tiles that have already arrived a few a frame, so a read
  // during the last of the loading can differ. A grain that moved would differ at every read, and fail.
  await expect.poll(() => sameAcross(page, 600), { timeout: process.env.CI ? 150_000 : 60_000, intervals: [1000] }).toBe(true);

  // With motion allowed (once the page has heard the change), the grain moves between the same two frames. A check
  // holds the page's thread, so the page is first given frames to hear the change.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await frames(page, 4);
  await expect.poll(() => sameAcross(page, 600), { timeout: 60_000, intervals: [500] }).toBe(false);
});

test("console mode: the header switch shows the readouts and the looks, calm mode ignores the keys, and it is remembered", async ({ page }) => {
  const fonts: string[] = [];
  page.on("request", (r) => { if (/jetbrains-mono/i.test(r.url())) fonts.push(r.url()); });
  await openGlobe(page);
  await expect(modeSwitch(page)).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("application").focus();
  await page.keyboard.press("1");
  await page.keyboard.press("5");
  await expect(plate(page)).toHaveCount(0);
  await expect(hud(page)).toHaveCount(0);
  await expect(page.getByRole("region", { name: /^Key for Heat in thermal infrared/ })).toHaveCount(0);
  expect(fonts).toEqual([]);

  await consoleOn(page);
  await expect(page.locator("html")).toHaveAttribute("data-mode", "console");
  await expect(hud(page).locator("dd").nth(0)).toHaveText(/^\d+\.\d\d° [NS] {2}\d+\.\d\d° [EW]$/);
  await expect(hud(page).locator("dd").nth(1)).toHaveText(/ km$/);
  await expect(hud(page).locator("dd").nth(2)).toHaveText(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC$/);
  // The console's monospace is fetched only now.
  await expect.poll(() => fonts.length).toBeGreaterThan(0);

  await page.getByRole("application").focus();
  await page.keyboard.press("2");
  await expect(hud(page).getByRole("radio", { name: "Night vision" })).toBeChecked();
  await expect(plate(page)).toContainText("night-vision");
  // Said by one live region that stays mounted (a region added with its text is often not announced), including
  // when the look is turned off and its plate goes.
  const said = page.getByRole("status").filter({ hasText: /night-vision/ });
  await expect(said).toHaveCount(1);
  await expect(said).toHaveClass(/visually-hidden/);
  await page.keyboard.press("0");
  await expect(plate(page)).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "No look: the plain picture." })).toHaveCount(1);
  await page.keyboard.press("2");
  await hud(page).getByRole("radio", { name: "Noir" }).check();
  await expect(plate(page)).toContainText("black and white");
  expect(await stages(page)).toEqual(["look_noir"]);
  await expect(page.getByRole("application")).toHaveAttribute("aria-keyshortcuts", "0 1 2 3 4 5 Plus -");
  // With a drawer open the corner's plate gives way; the display still says what kind of picture this is.
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await expect(plate(page)).toBeHidden();
  await expect(hud(page)).toContainText("Styled picture: its colours are changed");
  await page.getByRole("button", { name: "Layers", exact: true }).click();

  // Leaving turns the look off, and the keys go back to doing nothing.
  await modeSwitch(page).click();
  await expect(modeSwitch(page)).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("html")).not.toHaveAttribute("data-mode", "console");
  await expect(hud(page)).toHaveCount(0);
  await expect(plate(page)).toHaveCount(0);
  expect(await stages(page)).toEqual([]);
  await consoleOn(page);
  await expect(hud(page).getByRole("radio", { name: "None" })).toBeChecked();
  await expect(plate(page)).toHaveCount(0);

  await page.reload();
  await expect(modeSwitch(page)).toHaveAttribute("aria-pressed", "true");
  await expect(hud(page)).toBeVisible();
  await modeSwitch(page).click();
  await page.reload();
  await expect(modeSwitch(page)).toHaveAttribute("aria-pressed", "false");
  await expect(hud(page)).toHaveCount(0);
  // The switch belongs to the globe page only.
  await page.goto("/#/about");
  await expect(modeSwitch(page)).toHaveCount(0);
});

test("on a phone a look's plate takes the invitation's place at the foot, and a pill names it while a sheet is open", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openGlobe(page);
  const invitation = page.getByRole("region", { name: "Today's story" });
  await expect(invitation).toBeVisible();
  await consoleOn(page);
  await hud(page).getByRole("radio", { name: "Noir" }).check();
  await expect(plate(page)).toBeVisible();
  await expect(plate(page)).toContainText("black and white");
  await expect(invitation).toBeHidden();
  await hud(page).getByRole("radio", { name: "None" }).check();
  await expect(plate(page)).toHaveCount(0);
  await expect(invitation).toBeVisible();

  // A sheet hides the display and the plates: a pill still names the look, says it is styled, and turns it off.
  const pill = page.locator(".look-pill");
  await expect(pill).toBeHidden();
  await hud(page).getByRole("radio", { name: "CRT" }).check();
  await page.getByRole("button", { name: "Satellites", exact: true }).click();
  await expect(hud(page)).toBeHidden();
  await expect(plate(page)).toBeHidden();
  await expect(pill).toBeVisible();
  await expect(pill).toContainText("CRT");
  await expect(pill).toContainText("Styled picture: its colours are changed");
  await pill.getByRole("button", { name: "Turn the look off" }).click();
  await expect(pill).toHaveCount(0);
  expect(await stages(page)).toEqual([]);
});

test("the measured thermal look holds VIIRS brightness temperature on with its key in kelvin, and gives the visitor's own switches back", async ({ page }) => {
  await openGlobe(page);
  await consoleOn(page);
  await page.getByRole("application").focus();
  await page.keyboard.press("5");
  const measured = hud(page).getByRole("radio", { name: "Thermal, measured" });
  await expect(measured).toBeChecked();
  await expect(plate(page)).toHaveText(/^Measured by VIIRS on NOAA-20: brightness temperature at 11\.45 µm, daytime passes, on \d+ \w+ \d{4}\. (The key below reads it in kelvin|Its tiles are failing)/);
  // A registry layer, not a picture style: no post-process stage, and its key reads kelvin.
  expect(await stages(page)).toEqual([]);
  const key = page.getByRole("region", { name: /^Key for Heat in thermal infrared/ });
  await expect(key.locator(".ramp-labels")).toHaveText(/180\.0\s*K\s*340\.0/);

  // The Layers list shows it on and locked, and says why.
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  const list = page.locator("#drawer");
  const held = list.getByLabel(/^Heat in thermal infrared/);
  await expect(held).toBeChecked();
  await expect(held).toBeDisabled();
  await expect(held).toHaveAccessibleDescription(/On while the console's look is “Thermal, measured”/);

  // Another layer read on top, switched on by the visitor, ends the look: one at a time.
  await list.getByLabel(/^Sea surface temperature/).check();
  await expect(hud(page).getByRole("radio", { name: "None" })).toBeChecked();
  await expect(plate(page)).toHaveCount(0);
  await expect(held).not.toBeChecked();
  await expect(held).toBeEnabled();

  // The visitor's own switch survives the look: None gives it back as it was.
  await held.check();
  await measured.check();
  await expect(held).toBeDisabled();
  await hud(page).getByRole("radio", { name: "None" }).check();
  await expect(held).toBeChecked();
  await expect(held).toBeEnabled();

  // Without the visitor's switch, leaving console mode takes the look and its layer away.
  await held.uncheck();
  await measured.check();
  await expect(held).toBeChecked();
  await modeSwitch(page).click();
  await expect(held).not.toBeChecked();
  await expect(held).toBeEnabled();
  await expect(plate(page)).toHaveCount(0);
  expect(seriousProblems()).toEqual([]);
});
