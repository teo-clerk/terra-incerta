import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { card, FLEET_COUNT, HOUR_MS, isoSecond, LAYER_COUNT, NOW_MS, openGlobe, problems, searchFor, seriousProblems, serveFeeds, STORM_LAST } from "./globe-helpers";

// The globe as a field guide: everything on it opens a card, every card says how sure it is, and the honesty
// rules (doc 00) hold on screen. Satellite positions depend on the clock, so tests that click a satellite find
// it through the page's own screen-point hook instead of guessing pixels.

const drawer = (page: Page) => page.locator("#drawer");
const openDrawer = (page: Page, name: "Layers" | "Events" | "Satellites" | "Places") => page.getByRole("button", { name, exact: true }).click();
const height = (page: Page) => page.evaluate(() => window.__eoatlas!.cameraHeightKm());

/** Stops the clock so satellites hold still between reading their position and clicking it. */
const pauseClock = (page: Page) => page.getByRole("button", { name: "Pause the clock" }).click();

/** Opens the clock's popover: speed, Now, day steps and the scrubber live there. */
async function openClock(page: Page) {
  const clock = page.getByRole("button", { name: "Clock", exact: true });
  if ((await clock.getAttribute("aria-expanded")) !== "true") await clock.click();
}

/** A satellite marker that no other marker is near and no panel covers, in page coordinates, or null. */
async function loneSatellite(page: Page, label?: string) {
  const origin = await canvasOrigin(page);
  return page.evaluate(({ ox, oy, label }) => {
    const pts = window.__eoatlas!.satellitePoints();
    const clear = (p: { x: number; y: number }) => document.elementFromPoint(ox + p.x, oy + p.y)?.tagName === "CANVAS";
    const hit = pts.find((p) => (!label || p.label === label) && clear(p) &&
      pts.every((q) => q === p || Math.hypot(q.x - p.x, q.y - p.y) > 30));
    return hit ? { label: hit.label, x: ox + hit.x, y: oy + hit.y } : null;
  }, { ox: origin.x, oy: origin.y, label });
}

async function canvasOrigin(page: Page) {
  const box = await page.locator(".cesium-widget canvas").boundingBox();
  if (!box) throw new Error("no globe canvas");
  return box;
}

const invitation = (page: Page) => page.getByRole("region", { name: "Today's story" });

test("the invitation offers today's story, says what to do on a first visit, and a dismissed story is not offered again", async ({ page }) => {
  await openGlobe(page, "/#/", { firstRun: true });
  const offer = invitation(page);
  // No fire old enough for a picture after it, and no storm in the last three days: the strong quake leads.
  await expect(offer).toContainText("M 6.2, 30 km E of Testville");
  await expect(offer).toContainText("Magnitude 6.2");
  await expect(offer).toContainText("Or click anywhere on Earth.");
  await offer.getByRole("button", { name: "Not now" }).click();
  await expect(offer).toBeHidden();
  await page.reload();
  await expect.poll(() => page.evaluate(() => typeof window.__eoatlas?.cameraHeightKm === "function")).toBe(true);
  // The next story (a place worth a look) is offered instead, and the first visit is over.
  await expect(offer).toBeVisible();
  await expect(offer).not.toContainText("Testville");
  await expect(offer).not.toContainText("Or click anywhere on Earth.");
});

test("the invitation's fire flies there and opens its card, which leads with before and after; nothing goes to Element 84", async ({ page }) => {
  const toE84: string[] = [];
  page.on("request", (r) => { if (/element84|e84-earth-search/.test(r.url())) toE84.push(r.url()); });
  const oldFire = {
    id: "EONET_9100", title: "Wildfire Old Burn, Lake, Oregon", categories: [{ id: "wildfires" }], sources: [{ id: "IRWIN", url: "https://irwin.doi.gov/observer/" }],
    geometry: [{ date: isoSecond(NOW_MS - 8 * 24 * HOUR_MS), type: "Point", coordinates: [-120.5, 43.2], magnitudeValue: 12000, magnitudeUnit: "acres" }],
  };
  await openGlobe(page, "/#/", { extraEvents: [oldFire] });
  const offer = invitation(page);
  await expect(offer).toContainText("Wildfire Old Burn, Lake, Oregon");
  await expect(offer).toContainText("10 m pictures from before and after it");
  const before = await height(page);
  await offer.getByRole("button", { name: "Take me there" }).click();
  const fire = card(page, "Wildfire Old Burn, Lake, Oregon");
  await expect(fire).toBeVisible();
  await expect(offer).toBeHidden();
  await expect.poll(() => height(page)).toBeLessThan(before / 2);
  // Before and after comes first on a fire's card, above its other actions, and still waits for its own press.
  const pictureY = (await fire.getByText("Before and after at 10 m", { exact: true }).first().boundingBox())!.y;
  const seeY = (await fire.getByRole("button", { name: "See it from orbit" }).boundingBox())!.y;
  expect(pictureY).toBeLessThan(seeY);
  await page.waitForTimeout(1000);
  expect(toE84).toEqual([]);
});

test("clicking a satellite on the globe opens its card, in plain words first", async ({ page }) => {
  await openGlobe(page);
  await pauseClock(page);
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.satellitePoints().length)).toBeGreaterThan(0);
  let target = await loneSatellite(page);
  if (!target) {
    // Every marker in view overlaps another or sits under a panel: bring Sentinel-5P (no tandem partner) into view.
    await openDrawer(page, "Satellites");
    await drawer(page).getByRole("button", { name: /^Sentinel-5P/ }).click();
    await page.getByRole("button", { name: "Close the card" }).click();
    await openDrawer(page, "Satellites");
    target = await loneSatellite(page, "Sentinel-5P");
  }
  expect(target, "no satellite could be clicked without ambiguity").not.toBeNull();
  await page.mouse.click(target!.x, target!.y);
  const opened = card(page, target!.label);
  await expect(opened).toBeVisible();
  await expect(opened.locator(".card-plain")).not.toBeEmpty();
  await expect(opened.getByText("How it works")).toBeVisible();
  await expect(opened.getByText("How sure")).toBeVisible();
});

test("markers on top of each other ask which one you meant", async ({ page }) => {
  await openGlobe(page);
  await pauseClock(page);
  // Sentinel-6A and 6B fly 30 s apart: open 6A from the list (the camera flies to it if it is out of view), then
  // back away so the pair sits under one click.
  await openDrawer(page, "Satellites");
  await drawer(page).getByRole("button", { name: /^Sentinel-6A/ }).click();
  await expect(card(page, /^Sentinel-6A/)).toBeVisible();
  await openDrawer(page, "Satellites");
  await page.getByRole("button", { name: "Close the card" }).click();
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Zoom out" }).click();
  const origin = await canvasOrigin(page);
  const pair = await page.evaluate(() => {
    const pts = window.__eoatlas!.satellitePoints();
    const a = pts.find((p) => p.label.startsWith("Sentinel-6A"));
    const b = pts.find((p) => p.label === "Sentinel-6B");
    return a && b ? { x: a.x, y: a.y, apart: Math.hypot(a.x - b.x, a.y - b.y) } : null;
  });
  expect(pair, "Sentinel-6A and 6B should both be in view").not.toBeNull();
  expect(pair!.apart).toBeLessThan(10);
  await page.mouse.click(origin.x + pair!.x, origin.y + pair!.y);
  const chooser = page.getByRole("dialog", { name: "Several satellites here" });
  await expect(chooser).toBeVisible();
  await chooser.getByRole("button", { name: "Sentinel-6B" }).click();
  await expect(card(page, "Sentinel-6B")).toBeVisible();
});

test("a satellite card switches the layer its satellite made on and off", async ({ page }) => {
  await openGlobe(page, "/#/?sat=60989");
  const see = card(page, "Sentinel-2C").getByRole("button", { name: "See what it made" });
  const before = await see.getAttribute("aria-pressed");
  await see.click();
  await expect(see).toHaveAttribute("aria-pressed", before === "true" ? "false" : "true");
  await see.click();
  await expect(see).toHaveAttribute("aria-pressed", before ?? "false");
});

test("the satellite list reaches every satellite, and a retired one says when it ended", async ({ page }) => {
  await openGlobe(page);
  await openDrawer(page, "Satellites");
  await expect(drawer(page).locator(".sat-row")).toHaveCount(FLEET_COUNT);
  await drawer(page).getByRole("button", { name: /^Sentinel-1A/ }).click();
  const retired = card(page, "Sentinel-1A");
  await expect(retired.getByText("Ended operations 29 June 2026.")).toBeVisible();
  await expect(retired.locator(".status-word")).toHaveText("Retired");
});

test("past the orbit-data age limit, a satellite is withdrawn and its passes cancelled with a reason (R3)", async ({ page }) => {
  await openGlobe(page);
  await page.evaluate(() => window.__eoatlas?.jumpDays(25));
  await openDrawer(page, "Satellites");
  await drawer(page).getByRole("button", { name: /^Sentinel-2C/ }).click();
  const withdrawn = card(page, "Sentinel-2C");
  await expect(withdrawn.locator(".status-word")).toHaveText("Withdrawn");
  await expect(withdrawn.locator(".card-sub")).toContainText(/beyond the .*-day limit/);
  await searchFor(page, "Rome");
  await expect(card(page, /^Rome/).locator(".dep.tone-cancel").first()).toBeVisible();
});

test("every layer shows its origin and day, and one tap deeper its producer, licence and date (R1)", async ({ page }) => {
  // One card after another, each opened and checked: in a full run, under its load, longer than one test's usual time.
  test.setTimeout(180_000);
  await openGlobe(page);
  await openDrawer(page, "Layers");
  const cards = drawer(page).locator(".layer-card");
  // The registry's layers, and the sky's, the wind's, the ships', the aircraft's and the navigation map's rows at the
  // foot, which keep the same rule.
  await expect(cards).toHaveCount(LAYER_COUNT + 6);
  for (const c of await cards.all()) {
    await expect(c.locator(".badge").first()).toBeVisible();
    await expect(c.locator(".layer-line").first()).not.toBeEmpty();
    await c.getByText("What it is, and how sure").click();
    await expect(c.getByText("Producer", { exact: true })).toBeVisible();
    await expect(c.getByText("Licence", { exact: true })).toBeVisible();
    await expect(c.getByText("Data date", { exact: true })).toBeVisible();
  }
  await expect(drawer(page).getByRole("heading", { name: "The picture underneath" })).toBeVisible();
  // Caveats of the layers on screen are shown without opening anything.
  await expect(drawer(page).getByText("This view is from 2016. Anything built or burnt since then is not in it.").first()).toBeVisible();
  await expect(drawer(page).getByText("These lights are from 2016, not tonight.").first()).toBeVisible();
  // The clock is now, so the day's picture holds at its latest published day and says so.
  await expect(drawer(page).getByText(/latest published \(UTC\)/).first()).toBeVisible();
});

test("a place opens a card that abstains where evidence is missing and keeps the click private", async ({ page }) => {
  await openGlobe(page);
  await searchFor(page, "Rome");
  const point = card(page, /^Rome/);
  // What it cannot say yet is one tap deeper, below the picture and the passes.
  await point.getByText("What this observatory cannot say yet").click();
  await expect(point.locator(".badge-abstain").first()).toBeVisible();
  await expect(point.getByText(/Its height comes from the relief tile around it \(about \d+ km across\) on Amazon's servers/)).toBeVisible();
  await expect(point.getByText(/the point itself is not sent unless you ask for the picture/)).toBeVisible();
  await expect(point.getByRole("button", { name: "See it at 10 m" })).toBeVisible();
  await expect(point.getByText(/from orbit data of \d+ [A-Z][a-z]{2} \d{4}/)).toBeVisible();
  // Every pass says how sure it is.
  await expect(point.locator(".dep .remark").first()).toHaveText(/Orbit data [\d.]+ d old|Near the swath edge|No .*pass in \d+ h/);
});

test("a satellite named in a place's passes opens its own card, and Back returns", async ({ page }) => {
  await openGlobe(page);
  await searchFor(page, "Rome");
  const first = card(page, /^Rome/).locator("button.pass-name").first();
  const name = (await first.textContent())!.trim();
  await first.click();
  await expect(card(page, name)).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(card(page, /^Rome/)).toBeVisible();
});

test("a clicked point says how high it is, from the same tiles as the 3D relief, and the view tilts", async ({ page }) => {
  // Every elevation tile answers 768 m (a fixture), so the reading is exact and no network is involved.
  await page.route("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/**", (route) =>
    route.fulfill({ path: "e2e/fixtures/terrarium-768m.png", contentType: "image/png", headers: { "access-control-allow-origin": "*" } }));
  await openGlobe(page, "/#/?lat=45.833&lon=6.865&name=Mont%20Blanc");
  await expect(card(page, "Mont Blanc").locator(".height-line")).toHaveText("768 m above sea level");
  const tilt = page.getByRole("button", { name: "3D" });
  await expect(tilt).toHaveAttribute("aria-pressed", "false");
  await tilt.click();
  await expect(tilt).toHaveAttribute("aria-pressed", "true");
  await tilt.click();
  await expect(tilt).toHaveAttribute("aria-pressed", "false");
});

test("search finds a town offline and flies there", async ({ page }) => {
  await openGlobe(page);
  const start = await height(page);
  const box = page.getByRole("combobox", { name: "Search a place" });
  await box.fill("napl");
  await expect(page.getByRole("option", { name: /^Naples/ }).first()).toBeVisible();
  await box.press("Enter");
  await expect(card(page, /^Naples/)).toBeVisible();
  await expect.poll(() => height(page)).toBeLessThan(start / 3);
  await box.fill("zzqx");
  await expect(page.getByRole("status").filter({ hasText: /No place called "zzqx"/ })).toBeVisible();
});

test("a shared link opens the same card, and Escape closes it back to the globe", async ({ page }) => {
  await openGlobe(page, "/#/?sat=60989");
  await expect(card(page, "Sentinel-2C")).toBeVisible();
  await openDrawer(page, "Layers");
  await page.keyboard.press("Escape"); // an open drawer goes first
  await expect(drawer(page)).toHaveCount(0);
  await expect(card(page, "Sentinel-2C")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card(page, "Sentinel-2C")).toBeHidden();
  await expect(page.getByRole("application")).toBeFocused();
  expect(new URL(page.url()).hash).toBe("#/");
});

test("a link to a satellite this page does not know opens nothing and leaves the address clean", async ({ page }) => {
  await openGlobe(page, "/#/?sat=9999999");
  await expect(page.locator("aside.card")).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).hash).toBe("#/");
});

/** Scrolls the wheel over the middle of the globe and waits until the camera has come at least 10 % closer. */
async function wheelZoomsIn(page: Page, withCtrl: boolean) {
  const box = await canvasOrigin(page);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const before = await height(page);
  if (withCtrl) await page.keyboard.down("Control");
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, -120);
  if (withCtrl) await page.keyboard.up("Control");
  await expect.poll(() => height(page)).toBeLessThan(before * 0.9);
}

test("the mouse wheel zooms in", async ({ page }) => {
  await openGlobe(page);
  await wheelZoomsIn(page, false);
});

test("a trackpad pinch (Ctrl + wheel) zooms the globe, not the page", async ({ page }) => {
  await openGlobe(page);
  await wheelZoomsIn(page, true);
  expect(await page.evaluate(() => window.visualViewport?.scale ?? 1)).toBe(1);
});

test("the zoom buttons and the plus and minus keys zoom", async ({ page }) => {
  await openGlobe(page);
  const start = await height(page);
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(() => height(page)).toBeLessThan(start * 0.6);
  const zoomedIn = await height(page);
  await page.getByRole("button", { name: "Zoom out" }).click();
  await expect.poll(() => height(page)).toBeGreaterThan(zoomedIn * 1.6);
  await page.getByRole("application").focus();
  const beforeKey = await height(page);
  await page.keyboard.press("+");
  await expect.poll(() => height(page)).toBeLessThan(beforeKey * 0.6);
});

test("on a 2x screen the globe is drawn at 1.5x, and close in the 500 m city lights step aside for the 10 m mosaic", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1232, height: 640 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await openGlobe(page, "/#/?lat=41.39&lon=2.17&name=Barcelona");
  const ratio = await page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>(".cesium-widget canvas")!; return c.width / c.clientWidth; });
  expect(ratio).toBeCloseTo(1.5, 1);
  await page.getByRole("application").focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("+");
  await expect.poll(() => height(page), { timeout: 20_000 }).toBeLessThan(300);
  // Day or night at the place, a view this close names the mosaic, never the city lights stretched over it.
  await expect(page.getByRole("button", { name: /^Now showing Sentinel-2 cloudless mosaic/ })).toBeVisible();
  await context.close();
});

test("on a phone the card is a bottom sheet and nothing scrolls sideways", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await openGlobe(page, "/#/?sat=60989");
  const sheet = card(page, "Sentinel-2C");
  await expect(sheet).toBeVisible();
  const box = (await sheet.boundingBox())!;
  expect(box.x).toBe(0);
  expect(box.width).toBe(390);
  const handle = sheet.getByRole("button", { name: /Show (more|the whole|less)/ });
  await expect(handle).toBeVisible();
  await handle.click();
  await expect(sheet).toHaveAttribute("data-snap", "full");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // The full sheet covers the search, the tabs and the clock's pill: they leave the tab order with the view.
  await expect(page.getByRole("combobox", { name: "Search a place" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Layers", exact: true })).toBeHidden();
  await expect(page.locator(".clock-pill")).toBeHidden();
  await context.close();
});

const SST_LABEL = "Sea surface temperature (MUR, 1 km)";
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Every sea-temperature tile answers one colour from the key (18.00–18.15 °C), so readings are exact. */
async function solidSeaTemperature(page: Page) {
  await page.route(/GHRSST_L4_MUR_Sea_Surface_Temperature\//, (route) =>
    route.fulfill({ path: "e2e/fixtures/sst-18c.png", contentType: "image/png", headers: { "access-control-allow-origin": "*" } }));
}

async function switchLayer(page: Page, label: string, on = true) {
  const box = drawer(page).getByLabel(label);
  await box.evaluate((e) => e.scrollIntoView({ block: "center" }));
  if (on) await box.check(); else await box.uncheck();
}

test("an overlay shows its key and day, and reads the value under the cursor from that key", async ({ page }) => {
  await solidSeaTemperature(page);
  await openGlobe(page);
  await openDrawer(page, "Layers");
  await switchLayer(page, SST_LABEL);
  await openDrawer(page, "Layers");
  const key = page.getByRole("region", { name: `Key for ${SST_LABEL}` });
  await expect(key).toContainText("°C");
  // The clock is now and MUR lags: the layer holds at its latest published day and says so.
  await expect(key.locator(".plate-when")).toContainText("latest published");
  const globe = await canvasOrigin(page);
  // The reading comes from the drawn globe under the cursor: a move made before the tiles there are drawn reads
  // nothing until the next move, as for a visitor, so the cursor keeps moving a little until it reads.
  let step = 0;
  const reading = async () => {
    step += 1;
    await page.mouse.move(globe.x + globe.width / 2 + (step % 2) * 4, globe.y + globe.height / 2 + (step % 2) * 3);
    return (await key.locator(".key-reading").textContent({ timeout: 500 }).catch(() => null)) ?? "";
  };
  // The reading names the day it is for: the day on screen.
  await expect.poll(reading, { timeout: 30_000 }).toMatch(/^Under the cursor, \d{1,2} [A-Z][a-z]{2} \d{4} 18\.00–18\.15 °C$/);
});

test("leaving the globe for another page and coming back keeps the site working", async ({ page }) => {
  await openGlobe(page);
  await page.waitForTimeout(1500); // let the borders, labels and satellites finish drawing before the globe is taken down
  await page.getByRole("link", { name: "About" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Globe" }).click();
  await expect(page.getByRole("combobox", { name: "Search a place" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => typeof window.__eoatlas?.cameraHeightKm === "function")).toBe(true);
  expect(problems.filter((p) => /destroy|defaultDataSource|Rendering has stopped/i.test(p.text))).toEqual([]);
});

test("overlays are one at a time, and a daily layer follows the clock back a day at a time", async ({ page }) => {
  await solidSeaTemperature(page);
  await openGlobe(page);
  await openDrawer(page, "Layers");
  await switchLayer(page, SST_LABEL);
  await switchLayer(page, "Fires and hot spots (NASA VIIRS, 375 m)");
  await expect(drawer(page).getByLabel(SST_LABEL)).not.toBeChecked();
  await switchLayer(page, SST_LABEL);
  await expect(drawer(page).getByLabel("Fires and hot spots (NASA VIIRS, 375 m)")).not.toBeChecked();
  await openDrawer(page, "Layers");
  // The latest published MUR day is two days back; step the clock to the day before it. The clock runs at ×60, so
  // it is paused first and its own day is read: near midnight it is already a day ahead of the wall clock.
  await page.getByRole("button", { name: "Pause the clock" }).click();
  const wanted = isoDay(Date.now() - 3 * 86_400_000);
  const clockDay = await page.evaluate(() => window.__eoatlas!.clockDay());
  const steps = Math.round((Date.parse(clockDay) - Date.parse(wanted)) / 86_400_000);
  const request = page.waitForRequest((r) => r.url().includes(`MUR_Sea_Surface_Temperature/default/${wanted}/`));
  await openClock(page);
  for (let i = 0; i < steps; i++) await page.getByRole("button", { name: "Back one day" }).click();
  await request;
  const key = page.getByRole("region", { name: `Key for ${SST_LABEL}` });
  await expect(key.locator(".plate-when")).not.toContainText("latest published");
});

test("a clicked point's card gives the overlay's value there, for screens with no cursor", async ({ page }) => {
  await solidSeaTemperature(page);
  await openGlobe(page, "/#/?lat=36.5&lon=-30&name=Mid-Atlantic");
  await openDrawer(page, "Layers");
  await switchLayer(page, SST_LABEL);
  await openDrawer(page, "Layers");
  await expect(card(page, "Mid-Atlantic").locator(".overlay-value")).toHaveText("18.00–18.15 °C");
});

test("on a phone, a drawer opened over a card comes to the front, and picking from it brings a card back", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await openGlobe(page, "/#/?sat=60989");
  await expect(card(page, "Sentinel-2C")).toBeVisible();
  await openDrawer(page, "Satellites");
  await expect(drawer(page)).toBeVisible();
  await expect(card(page, "Sentinel-2C")).toBeHidden();
  await drawer(page).getByRole("button", { name: /Sentinel-1C/ }).click();
  await expect(card(page, "Sentinel-1C")).toBeVisible();
  await context.close();
});

test("a live event opens from the Events drawer in plain words, and See it from orbit sets its day and layers", async ({ page }) => {
  await openGlobe(page);
  await openDrawer(page, "Events");
  await expect(drawer(page)).toContainText("NASA EONET (storms, fires, ice): 2 events");
  await expect(drawer(page)).toContainText("USGS earthquakes: 1 event");
  await drawer(page).getByRole("button", { name: /Typhoon Testa/ }).click();
  const storm = card(page, "Typhoon Testa");
  await expect(storm).toContainText("Storm · NASA EONET");
  await expect(storm).toContainText("with sustained winds of 80 knots (148 km/h)");
  await expect(storm).toContainText("Its track holds 3 reports");
  await expect(page).toHaveURL(/#\/\?event=eonet-EONET_9001$/);
  const day = new Date(STORM_LAST).toISOString().slice(0, 10);
  const trueColour = page.waitForRequest((r) => r.url().includes("VIIRS_NOAA20_CorrectedReflectance_TrueColor") && r.url().includes(`/${day}/`));
  const rain = page.waitForRequest((r) => r.url().includes("IMERG_Precipitation_Rate") && r.url().includes(`/${day}/`));
  await expect(storm).toContainText("switches on true colour and rain");
  await storm.getByRole("button", { name: "See it from orbit" }).click();
  await Promise.all([trueColour, rain]);
  await expect(page.getByRole("region", { name: /^Key for Rain/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Run the clock" })).toBeVisible();
});

test("a shared link opens an event's card, and its pin on the globe opens it again", async ({ page }) => {
  await openGlobe(page, "/#/?event=eonet-EONET_9003");
  const etna = card(page, "Etna Volcano, Italy");
  await expect(etna).toContainText("lists Etna Volcano (Italy) as erupting since 1 Feb 2025");
  await etna.getByText("How sure").click();
  await expect(etna.getByRole("link", { name: "Smithsonian Global Volcanism Program" })).toHaveAttribute("href", /^https:\/\/volcano\.si\.edu\//);
  await page.keyboard.press("Escape");
  await expect(etna).toBeHidden();
  const origin = await canvasOrigin(page);
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.eventPoints().some((p) => p.label === "Etna Volcano, Italy"))).toBe(true);
  const pin = await page.evaluate(() => window.__eoatlas!.eventPoints().find((p) => p.label === "Etna Volcano, Italy")!);
  await page.mouse.click(origin.x + pin.x, origin.y + pin.y);
  await expect(etna).toBeVisible();
});

test("a feed that fails says so in the Events drawer while the others still draw, and can be asked again", async ({ page }) => {
  await openGlobe(page, "/#/", { quakesDown: true });
  await openDrawer(page, "Events");
  await expect(drawer(page).getByRole("alert")).toContainText("USGS earthquakes did not load (HTTP 503); the other events still show.");
  await expect(drawer(page).getByRole("button", { name: /Typhoon Testa/ })).toBeVisible();
  await page.unroute("https://earthquake.usgs.gov/**");
  await serveFeeds(page);
  await drawer(page).getByRole("button", { name: "Try again" }).click();
  await expect(drawer(page)).toContainText("USGS earthquakes: 1 event");
});

test("a shared link to an event whose feed failed is kept, and its card opens once the feed is asked again", async ({ page }) => {
  await openGlobe(page, "/#/?event=usgs-us9test1", { quakesDown: true });
  await openDrawer(page, "Events");
  await expect(drawer(page).getByRole("alert")).toContainText("USGS earthquakes did not load");
  await expect(page.getByRole("button", { name: "Events", exact: true })).toHaveAccessibleDescription("An event feed did not load.");
  await expect(page).toHaveURL(/#\/\?event=usgs-us9test1$/);
  await page.unroute("https://earthquake.usgs.gov/**");
  await serveFeeds(page);
  await drawer(page).getByRole("button", { name: "Try again" }).click();
  await expect(card(page, "M 6.2, 30 km E of Testville")).toContainText("A magnitude 6.2 earthquake 25 km deep");
});

test("an event is on the globe only once the clock reaches its first report", async ({ page }) => {
  await openGlobe(page);
  await openDrawer(page, "Events");
  const quakeRow = drawer(page).getByRole("button", { name: /M 6\.2, 30 km E of Testville/ });
  await expect(quakeRow).not.toContainText("Later");
  await page.evaluate(() => window.__eoatlas!.jumpDays(-1));
  await expect(quakeRow).toContainText("Later");
});

test("a place worth a look opens at an angle, with its layer, its time of day and what to look for", async ({ page }) => {
  await openGlobe(page);
  await openDrawer(page, "Places");
  await drawer(page).getByRole("button", { name: /^Mont Blanc/ }).click();
  const blanc = card(page, "Mont Blanc");
  await expect(blanc).toContainText("Worth a look");
  await expect(blanc).toContainText("Look for: The Mer de Glace");
  await expect(page).toHaveURL(/#\/\?sight=mont-blanc$/);
  await expect(page.getByRole("region", { name: /^Key for Snow cover/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Run the clock" })).toBeVisible();
  await expect.poll(() => height(page)).toBeLessThan(200);
  await expect(page.getByRole("button", { name: "3D" })).toHaveAttribute("aria-pressed", "true");
});

test("on a phone a place worth a look lands above the card's sheet, not under it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openGlobe(page);
  await openDrawer(page, "Places");
  await drawer(page).getByRole("button", { name: /^Venice lagoon/ }).click();
  const venice = card(page, "Venice lagoon");
  await expect(venice).toContainText("Look for:");
  await expect.poll(() => height(page)).toBeLessThan(80);
  const sheet = (await venice.boundingBox())!;
  const tabs = (await page.getByRole("navigation", { name: "Explore" }).boundingBox())!;
  const at = await page.evaluate(() => window.__eoatlas!.pageXYOf(12.335, 45.437, 0));
  expect(at).not.toBeNull();
  expect(at!.y).toBeLessThan(sheet.y);
  expect(at!.y).toBeGreaterThan(tabs.y + tabs.height);
});

test("on a portrait tablet the card rises as a sheet too, and a place lands above it", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await openGlobe(page);
  await openDrawer(page, "Places");
  await drawer(page).getByRole("button", { name: /^Venice lagoon/ }).click();
  const venice = card(page, "Venice lagoon");
  await expect(venice).toContainText("Look for:");
  await expect.poll(() => height(page)).toBeLessThan(80);
  const sheet = (await venice.boundingBox())!;
  const tabs = (await page.getByRole("navigation", { name: "Explore" }).boundingBox())!;
  // One sheet across the bottom, not a side card over the search column.
  expect(sheet.width).toBeGreaterThan(780);
  expect(sheet.y).toBeGreaterThan(tabs.y + tabs.height);
  const at = await page.evaluate(() => window.__eoatlas!.pageXYOf(12.335, 45.437, 0));
  expect(at).not.toBeNull();
  expect(at!.y).toBeLessThan(sheet.y);
  expect(at!.y).toBeGreaterThan(tabs.y + tabs.height);
});

test("on a laptop a place lands in the middle of the globe the card and the drawer leave, not under them", async ({ page }) => {
  await page.setViewportSize({ width: 1232, height: 640 });
  await openGlobe(page);
  // How far (px) a point sits from the middle of the strip between the drawer (if open) and the card.
  const offMiddle = async (lon: number, lat: number, name: string | RegExp) => {
    const box = await card(page, name).boundingBox();
    const open = await drawer(page).isVisible();
    const side = open ? await drawer(page).boundingBox() : null;
    const at = await page.evaluate(([x, y]) => window.__eoatlas!.pageXYOf(x, y, 0), [lon, lat]);
    if (!box || !at) return Infinity;
    const left = side ? side.x + side.width : 0;
    return Math.abs(at.x - (left + box.x) / 2);
  };
  // Straight down, from the search.
  await searchFor(page, "Rome");
  await expect(card(page, /^Rome/)).toBeVisible();
  await expect.poll(() => offMiddle(12.481, 41.898, /^Rome/), { timeout: 15_000 }).toBeLessThan(24);
  // With a drawer open beside the card: the strip runs from the drawer's edge.
  await openDrawer(page, "Layers");
  await expect(drawer(page)).toBeVisible();
  await searchFor(page, "Paris");
  await expect(card(page, /^Paris/)).toBeVisible();
  await expect(drawer(page)).toBeVisible();
  await expect.poll(() => offMiddle(2.331, 48.869, /^Paris/), { timeout: 15_000 }).toBeLessThan(24);
  // At an angle, from a place worth a look.
  await openDrawer(page, "Places");
  await drawer(page).getByRole("button", { name: /^Venice lagoon/ }).click();
  await expect(card(page, "Venice lagoon")).toContainText("Look for:");
  await expect.poll(() => offMiddle(12.335, 45.437, "Venice lagoon"), { timeout: 15_000 }).toBeLessThan(24);
});

test("the next place worth a look hands over the overlay the last one switched on", async ({ page }) => {
  await openGlobe(page);
  await openDrawer(page, "Places");
  await drawer(page).getByRole("button", { name: "Mont Blanc" }).click();
  await expect(page.getByRole("region", { name: /^Key for Snow cover/ })).toBeVisible();
  await openDrawer(page, "Places");
  await expect(drawer(page).getByRole("button", { name: "Mont Blanc" })).toHaveAttribute("aria-current", "true");
  await drawer(page).getByRole("button", { name: "Rondônia" }).click();
  await expect(page.getByRole("region", { name: /^Key for Land cover/ })).toBeVisible();
  await expect(page.getByRole("region", { name: /^Key for Snow cover/ })).toHaveCount(0);
});

test("Back to a place worth a look shows it again", async ({ page }) => {
  await openGlobe(page);
  await openDrawer(page, "Places");
  await drawer(page).getByRole("button", { name: "Mont Blanc" }).click();
  await expect(card(page, "Mont Blanc")).toBeVisible();
  await openDrawer(page, "Places");
  await drawer(page).getByRole("button", { name: "Everest" }).click();
  await expect(card(page, "Everest")).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.pageXYOf(86.925, 27.988, 5500))).not.toBeNull();
  await card(page, "Everest").getByRole("button", { name: "Back" }).click();
  await expect(card(page, "Mont Blanc")).toContainText("Look for: The Mer de Glace");
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.pageXYOf(6.865, 45.833, 2500))).not.toBeNull();
  await expect.poll(() => height(page)).toBeLessThan(200);
});

test("a link to a place worth a look still lands when no satellite can be drawn", async ({ page }) => {
  const elements = JSON.parse(readFileSync("public/data/elements.json", "utf8")) as Record<string, unknown>;
  await page.route("**/data/elements.json", (route) => route.fulfill({ json: { ...elements, satellites: [] } }));
  await openGlobe(page, "/#/?sight=uyuni");
  await expect(card(page, "Salar de Uyuni")).toBeVisible();
  await expect.poll(() => height(page)).toBeLessThan(400);
});

test("a shared link to a place worth a look lands at its angle", async ({ page }) => {
  await openGlobe(page, "/#/?sight=everest");
  await expect(card(page, "Everest")).toContainText("The highest point on Earth, 8,849 m.");
  await expect.poll(() => height(page)).toBeLessThan(100);
  await expect(page.getByRole("button", { name: "3D" })).toHaveAttribute("aria-pressed", "true");
});

test("records frame time over ten seconds of orbit animation (doc 09 §5; recorded, not asserted)", async ({ page }) => {
  await openGlobe(page);
  await page.waitForTimeout(10_000);
  const stats = await page.evaluate(() => window.__eoatlas?.frameStats());
  expect(stats?.frames ?? 0).toBeGreaterThan(10);
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/frame-time.json", JSON.stringify({ ...stats, note: "headless browser; an upper bound on a visitor's GPU" }, null, 1));
  // Recorded, not asserted: headless rendering is far slower than a visitor's GPU.
  test.info().annotations.push({ type: "frame-time", description: JSON.stringify(stats) });
});

test.afterAll(() => {
  const serious = seriousProblems();
  expect(serious.map((p) => `${p.text} ${p.url}`), serious.map((p) => p.text).join("\n")).toEqual([]);
});

test("the clock's popover steps a day at a time, and Escape closes it before it closes anything else", async ({ page }) => {
  await openGlobe(page);
  await pauseClock(page);
  await openDrawer(page, "Layers");
  const clock = page.getByRole("button", { name: "Clock", exact: true });
  await clock.click();
  await expect(clock).toHaveAttribute("aria-expanded", "true");
  const start = await page.evaluate(() => window.__eoatlas!.clockDay());
  const back = page.getByRole("button", { name: "Back one day" });
  await back.click();
  await back.click();
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.clockDay())).toBe(isoDay(Date.parse(start) - 2 * 86_400_000));
  // A press on the popover's own text keeps focus inside the clock, so the Escape below is still the popover's.
  await page.locator(".clock-big").click();
  await page.keyboard.press("Escape");
  await expect(back).toBeHidden();
  await expect(clock).toBeFocused();
  await expect(clock).toHaveAttribute("aria-expanded", "false");
  // The first Escape was the popover's alone: the drawer is still open until the next one.
  await expect(drawer(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer(page)).toBeHidden();
});

test("the clock's popover closes when the globe is clicked, and play and pause stay in the pill", async ({ page }) => {
  await openGlobe(page);
  await page.getByRole("button", { name: "Clock", exact: true }).click();
  await expect(page.getByRole("button", { name: "Back to now" })).toBeVisible();
  const box = (await canvasOrigin(page));
  await page.mouse.click(box.x + 40, box.y + box.height / 2);
  await expect(page.getByRole("button", { name: "Back to now" })).toBeHidden();
  await pauseClock(page);
  await expect(page.getByRole("button", { name: "Run the clock" })).toBeVisible();
});

test("a visitor who asks for more contrast gets solid panels, header and clock included", async ({ page }) => {
  await page.emulateMedia({ contrast: "more" });
  await openGlobe(page);
  for (const selector of [".topbar", ".clock-pill", ".hud-tabs", ".search input"]) {
    const style = await page.locator(selector).first().evaluate((el) => {
      const s = getComputedStyle(el);
      return { background: s.backgroundColor, blur: s.backdropFilter };
    });
    expect(style, selector).toEqual({ background: "rgb(28, 28, 30)", blur: "none" });
  }
});

const shown = (page: Page) => page.evaluate(() => window.__eoatlas!.shown());

/** Waits until the satellites, the events and the place names are all loaded, so that "none shown" means held back. */
async function everythingLoaded(page: Page) {
  await expect.poll(async () => {
    const s = await shown(page);
    return s.satellites > 0 && s.eventsDrawn > 0 && s.namesReady;
  }).toBe(true);
}

test("the landing globe is quiet: satellites as dots, no names, strips, events or place names, and the Earth large", async ({ page }) => {
  await openGlobe(page);
  await everythingLoaded(page);
  // Several layout passes, so a name that was going to be placed would have been.
  await page.waitForTimeout(1500);
  const s = await shown(page);
  expect(s).toMatchObject({ satelliteNames: 0, paint: false, events: 0, placeNames: 0, placeSign: false });
  expect(s.earthShareOfHeight).toBeGreaterThan(0.7);
});

test("opening Satellites names them and paints their strips; opening Events draws the marks", async ({ page }) => {
  await openGlobe(page);
  await everythingLoaded(page);
  await openDrawer(page, "Satellites");
  await expect.poll(async () => (await shown(page)).paint).toBe(true);
  await expect.poll(async () => (await shown(page)).satelliteNames).toBeGreaterThan(0);
  // Cesium adds a letter to its atlas a frame after a name first needs it: every letter arrives.
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.missingLetters())).toEqual([]);
  await openDrawer(page, "Satellites");
  await expect.poll(async () => (await shown(page)).satelliteNames).toBe(0);
  await openDrawer(page, "Events");
  await expect.poll(async () => (await shown(page)).events).toBeGreaterThan(0);
});

test("a hidden event cannot be clicked: the ground under it opens instead", async ({ page }) => {
  await openGlobe(page);
  await everythingLoaded(page);
  const etna = await page.evaluate(() => window.__eoatlas!.pageXYOf(14.999, 37.748, 0));
  expect(etna).not.toBeNull();
  await page.mouse.click(etna!.x, etna!.y);
  await expect(page.getByRole("complementary")).toBeVisible();
  await expect(card(page, "Etna Volcano, Italy")).toHaveCount(0);
  // An open card names its place with a dot and a sign.
  await expect.poll(async () => (await shown(page)).placeSign).toBe(true);
});

test("with motion allowed, a closed card and drawer leave the way they came, then are gone", async ({ page }) => {
  await openGlobe(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await searchFor(page, "Rome");
  const rome = card(page, /^Rome/);
  await expect(rome).toBeVisible();
  await rome.getByRole("button", { name: "Close the card" }).click();
  await expect(page.locator(".globe-wrap.card-leaving")).toHaveCount(1);
  await expect(rome).toHaveCount(0);
  await expect(page.locator(".globe-wrap.card-leaving")).toHaveCount(0);
  await openDrawer(page, "Layers");
  await expect(drawer(page)).toBeVisible();
  await drawer(page).locator("summary").first().focus();
  await page.keyboard.press("Escape");
  await expect(page.locator(".globe-wrap.drawer-leaving")).toHaveCount(1);
  await expect(drawer(page)).toHaveCount(0);
  // Closed from inside, the drawer hands the focus back to its tab.
  await expect(page.getByRole("button", { name: "Layers", exact: true })).toBeFocused();
  // Asked for again while it leaves, a drawer stays: its tab pressed again well inside the exit. The second press
  // waits for a microtask, after React has drawn the first (as it has between any two real presses).
  const tab = page.getByRole("button", { name: "Layers", exact: true });
  await tab.click();
  await expect(drawer(page)).toBeVisible();
  await tab.evaluate((b: HTMLElement) => { b.click(); queueMicrotask(() => b.click()); });
  await page.waitForTimeout(500);
  await expect(drawer(page)).toBeVisible();
  await expect(page.locator(".globe-wrap.drawer-leaving")).toHaveCount(0);
  // And a card closed and opened again at once stays open.
  await openDrawer(page, "Satellites");
  const row = drawer(page).getByRole("button", { name: /^Sentinel-2C/ });
  await row.click();
  const sat = card(page, "Sentinel-2C");
  await expect(sat).toBeVisible();
  const close = sat.getByRole("button", { name: "Close the card" });
  await page.evaluate(([c, r]) => { (c as HTMLElement).click(); queueMicrotask(() => (r as HTMLElement).click()); }, [await close.elementHandle(), await row.elementHandle()]);
  await page.waitForTimeout(500);
  await expect(sat).toBeVisible();
  await expect(page.locator(".globe-wrap.card-leaving")).toHaveCount(0);
});
