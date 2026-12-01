import { expect, test, type Page, type Request } from "@playwright/test";
import { card, openGlobe, seriousProblems } from "./globe-helpers";

// Ships from Digitraffic (fusion phase 7, stage 1): nothing is asked of it before the switch; once on, the browser
// asks it, saying who is asking and nothing of the visitor's; ships are drawn at the clock's time from their reports,
// the stale ones not at all; a throttled answer is said; turning the switch off stops the asking.

const SHIPS = "Ships around Finland and the Baltic";
const DIGITRAFFIC = /^https:\/\/meri\.digitraffic\.fi\/api\/ais\/v1\/locations/;

type Ship = { mmsi: number; ageMin: number; heading?: number; sog?: number; at?: [number, number] };

/** Digitraffic's answer, its reports aged from now. */
function answer(ships: Ship[]) {
  const now = Date.now();
  return {
    type: "FeatureCollection", dataUpdatedTime: new Date(now - 5_000).toISOString(),
    features: ships.map(({ mmsi, ageMin, heading = 90, sog = 12, at = [24.9, 60.1] }) => ({
      mmsi, type: "Feature", geometry: { type: "Point", coordinates: at },
      properties: { mmsi, sog, cog: 95, navStat: 0, rot: 0, posAcc: true, raim: false, heading, timestamp: 30, timestampExternal: now - ageMin * 60_000 },
    })),
  };
}

const FLEET: Ship[] = [
  { mmsi: 230999001, ageMin: 1, at: [24.9, 60.1] },
  { mmsi: 230999002, ageMin: 20, heading: 511, sog: 0.2, at: [22.2, 60.4] },
  { mmsi: 265999003, ageMin: 30, at: [18.1, 59.3] },
  // Silent for two hours: not drawn.
  { mmsi: 276999004, ageMin: 120, at: [24.7, 59.4] },
];

/** Answers Digitraffic's preflight and its locations; records each request. */
async function serveShips(page: Page, { status = 200, retryAfter }: { status?: number; retryAfter?: string } = {}): Promise<Request[]> {
  const asked: Request[] = [];
  await page.route(DIGITRAFFIC, (route) => {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "Digitraffic-User", "access-control-expose-headers": "Retry-After" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    asked.push(route.request());
    if (status !== 200) return route.fulfill({ status, body: "", headers: { ...cors, ...(retryAfter ? { "retry-after": retryAfter } : {}) } });
    return route.fulfill({ json: answer(FLEET), headers: cors });
  });
  return asked;
}

async function shipsSwitch(page: Page, on: boolean) {
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  const box = page.locator("#drawer").getByLabel(SHIPS);
  await box.evaluate((e) => e.scrollIntoView({ block: "center" }));
  // The short line names the host beside the switch; its full sentence is in the row's disclosure.
  await expect(page.locator("#layer-ships-asks")).toContainText(on ? "Asks meri.digitraffic.fi only when on" : "Asking meri.digitraffic.fi about once a minute");
  const card = page.locator("#drawer .layer-card", { has: page.locator("#layer-ships") });
  await expect(card).toContainText(on ? "Turning this on asks meri.digitraffic.fi" : "Your browser is asking meri.digitraffic.fi");
  await box.setChecked(on);
  await page.getByRole("button", { name: "Layers", exact: true }).click();
}

const drawn = (page: Page) => page.evaluate(() => window.__eoatlas!.shipsDrawn());
const plate = (page: Page) => page.getByRole("region", { name: "Key for the ships" });

test("ships are asked for only once their switch is on, and drawn from their reports, the silent ones not", async ({ page }) => {
  const asked = await serveShips(page);
  await openGlobe(page);
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await expect(page.locator("#drawer").getByLabel(SHIPS)).not.toBeChecked();
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  expect(asked).toHaveLength(0);
  expect(await drawn(page)).toBeNull();

  await shipsSwitch(page, true);
  await expect.poll(() => asked.length).toBe(1);
  // Who is asking, and nothing of the visitor's: no referrer, no cookie, and the first request asks for every ship.
  const headers = await asked[0].allHeaders();
  expect(headers["digitraffic-user"]).toBeTruthy();
  expect(headers.referer).toBeUndefined();
  expect(headers.cookie).toBeUndefined();
  // The site's own address goes with every request from one site to another, as About says.
  expect(headers.origin).toBe("http://127.0.0.1:4173");
  expect(asked[0].url()).toBe("https://meri.digitraffic.fi/api/ais/v1/locations");

  await expect.poll(async () => (await drawn(page))?.shown ?? 0).toBe(3);
  const marks = (await drawn(page))!.marks;
  expect(marks.map((m) => m.mmsi).sort()).toEqual([230999001, 230999002, 265999003]);
  const fresh = marks.find((m) => m.mmsi === 230999001)!;
  const older = marks.find((m) => m.mmsi === 265999003)!;
  expect(fresh.directionDeg).toBe(90);
  expect(fresh.alpha).toBe(1);
  expect(older.alpha).toBeLessThan(fresh.alpha);
  // No heading, and too slow for its course to mean anything: a dot.
  expect(marks.find((m) => m.mmsi === 230999002)!.directionDeg).toBeNull();

  await expect(plate(page)).toContainText("Reports from Digitraffic, as of");
  // The clock plays at 60 times from landing, so it is soon ahead of now: either way, three ships.
  await expect(plate(page)).toContainText(/3 ships (are )?drawn/);
  await expect(page.locator(".credits")).toContainText("Source: Fintraffic / digitraffic.fi");
  // Said once, in the page's one live region for the ships.
  await expect(page.getByRole("status").filter({ hasText: /^Ships drawn\.$/ })).toHaveCount(1);
  expect(seriousProblems()).toEqual([]);
});

test("a day back on the clock there are no ships, and the clock says so", async ({ page }) => {
  await serveShips(page);
  await openGlobe(page);
  await shipsSwitch(page, true);
  await expect.poll(async () => (await drawn(page))?.shown ?? 0).toBe(3);
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await page.evaluate(() => window.__eoatlas!.jumpDays(-1));
  await expect.poll(async () => (await drawn(page))?.shown ?? -1).toBe(0);
  await expect(plate(page)).toContainText("0 ships drawn at the clock's time");
  await page.getByRole("button", { name: "Clock", exact: true }).click();
  await expect(page.getByRole("group", { name: "Clock controls" })).toContainText(/Nothing at this time from ships, which cover the time since \d\d:\d\d UTC, from this visit's first report/);
});

test("a day ahead on the clock each ship stays where it last reported, as the plate says", async ({ page }) => {
  await serveShips(page);
  await openGlobe(page);
  await shipsSwitch(page, true);
  await expect.poll(async () => (await drawn(page))?.shown ?? 0).toBe(3);
  await page.getByRole("button", { name: "Pause the clock" }).click();
  await page.evaluate(() => window.__eoatlas!.jumpDays(1));
  await expect(plate(page)).toContainText("The clock is ahead of now: 3 ships are drawn where they last reported");
  const fresh = (await drawn(page))!.marks.find((m) => m.mmsi === 230999001)!;
  expect(fresh.ageMs).toBeLessThan(5 * 60_000);
});

test("a throttled answer is said, and no ship is drawn", async ({ page }) => {
  await serveShips(page, { status: 429, retryAfter: "600" });
  await openGlobe(page);
  await shipsSwitch(page, true);
  await expect(plate(page)).toContainText("Digitraffic asked to be asked less often");
  expect((await drawn(page))?.shown ?? 0).toBe(0);
});

test("turning the switch off stops the asking and takes the ships and their credit away", async ({ page }) => {
  const asked = await serveShips(page);
  await openGlobe(page);
  await shipsSwitch(page, true);
  await expect.poll(async () => (await drawn(page))?.shown ?? 0).toBe(3);
  await shipsSwitch(page, false);
  await expect.poll(() => drawn(page)).toBeNull();
  await expect(plate(page)).toHaveCount(0);
  await expect(page.locator(".credits")).not.toContainText("Fintraffic");
  const after = asked.length;
  await page.waitForTimeout(1_500);
  expect(asked.length).toBe(after);
});

// Stage 2: a ship's card, its details asked of Digitraffic once on opening, its ring, Follow, and its link.
const VESSEL = /^https:\/\/meri\.digitraffic\.fi\/api\/ais\/v1\/vessels\/(\d+)$/;
const FRESH = 230999001;

/** Answers Digitraffic's vessel details for the fresh ship (404 for any other); records each request's MMSI. */
async function serveVessels(page: Page): Promise<number[]> {
  const asked: number[] = [];
  await page.route(VESSEL, (route) => {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "Digitraffic-User" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const mmsi = Number(VESSEL.exec(route.request().url())![1]);
    asked.push(mmsi);
    if (mmsi !== FRESH) return route.fulfill({ status: 404, body: "", headers: cors });
    return route.fulfill({
      headers: cors,
      json: {
        mmsi, name: "TEST CARRIER", callSign: "OH1234", imo: 9260275, shipType: 70, destination: "HELSINKI", draught: 72,
        eta: (11 << 16) | (25 << 11) | (6 << 6) | 30, referencePointA: 100, referencePointB: 20, referencePointC: 10, referencePointD: 10,
        posType: 1, timestamp: Date.now(),
      },
    });
  });
  return asked;
}

/** Clicks a drawn ship where it is on screen. */
async function clickShip(page: Page, mmsi: number) {
  await page.evaluate(() => window.__eoatlas!.lookFrom(24.9, 60.1, 600));
  await expect.poll(async () => (await drawn(page))?.points.some((p) => p.id === `ship-${mmsi}`) ?? false).toBe(true);
  const at = (await drawn(page))!.points.find((p) => p.id === `ship-${mmsi}`)!;
  const box = (await page.locator(".cesium-widget canvas").boundingBox())!;
  await page.mouse.click(box.x + at.x, box.y + at.y);
}

test("a ship clicked opens its card: its crew's details asked once, how far it could have gone, and Follow", async ({ page }) => {
  await serveShips(page);
  const vessels = await serveVessels(page);
  await openGlobe(page);
  await shipsSwitch(page, true);
  await expect.poll(async () => (await drawn(page))?.shown ?? 0).toBe(3);
  await page.getByRole("button", { name: "Pause the clock" }).click();
  expect(vessels).toEqual([]);
  await clickShip(page, FRESH);

  const opened = card(page, "TEST CARRIER");
  await expect(opened).toBeVisible();
  await expect(opened).toContainText("Cargo ship");
  await expect(opened).toContainText("12 knots (22 km/h) on course 095°. Its crew's status: under way using its engine.");
  await expect(opened).toContainText("HELSINKI");
  await expect(opened).toContainText("25 Nov, 06:30 UTC");
  await expect(opened).toContainText("120 m × 20 m");
  expect(page.url()).toContain(`#/?ship=${FRESH}`);
  expect(vessels).toEqual([FRESH]);
  // Drawn larger, with a ring as far as 12 knots goes in the minute or so since its report.
  await expect.poll(async () => (await drawn(page))?.selected).toBe(FRESH);
  await expect.poll(async () => (await drawn(page))?.ringKm ?? 0).toBeGreaterThan(0.3);
  await expect(opened).toContainText(/it could be up to \d+\.\d km from where it reported/);

  const followIt = opened.getByRole("button", { name: "Follow it" });
  await expect(followIt).toHaveAttribute("aria-pressed", "false");
  await followIt.click();
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.trackedId())).toBe(`follow-ship-${FRESH}`);
  await expect(followIt).toHaveAttribute("aria-pressed", "true");
  await expect(opened.getByRole("status")).toContainText("Following it, with a line through where it was seen this visit.");
  // On a phone the sheet drops to its smallest step, so the ship at the canvas's middle is not under it.
  await expect(opened).toHaveAttribute("data-snap", "peek");
  await followIt.click();
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.trackedId())).toBeNull();
  await expect(followIt).toBeFocused();

  // Closed and opened again: its details are not asked twice.
  await opened.getByRole("button", { name: /close/i }).click();
  await clickShip(page, FRESH);
  await expect(card(page, "TEST CARRIER")).toBeVisible();
  expect(vessels).toEqual([FRESH]);
  expect(seriousProblems()).toEqual([]);
});

test("a ship's link opened with ships off asks Digitraffic nothing until they are turned on from its card", async ({ page }) => {
  const asked = await serveShips(page);
  const vessels = await serveVessels(page);
  await openGlobe(page, `/#/?ship=${FRESH}`);
  const off = card(page, `Ship ${FRESH}`);
  await expect(off).toContainText("Ships are off, so this ship is not shown.");
  await expect(off).toContainText("Turning them on asks meri.digitraffic.fi");
  await page.waitForTimeout(500);
  expect(asked).toHaveLength(0);
  expect(vessels).toHaveLength(0);

  await off.getByRole("button", { name: "Turn ships on" }).click();
  await expect(card(page, "TEST CARRIER")).toBeVisible();
  // The button pressed is gone: the focus moves to the ship's card's heading, not to the page.
  await expect(card(page, "TEST CARRIER").getByRole("heading", { name: "TEST CARRIER" })).toBeFocused();
  expect(asked.length).toBeGreaterThan(0);
  // Flown to once it is drawn.
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.cameraHeightKm()), { timeout: 15_000 }).toBeLessThan(400);
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await expect(page.locator("#drawer").getByLabel(SHIPS)).toBeChecked();
});

test("a link to a ship Digitraffic has not heard from within the hour says so", async ({ page }) => {
  await serveShips(page);
  await serveVessels(page);
  await openGlobe(page);
  await shipsSwitch(page, true);
  await expect.poll(async () => (await drawn(page))?.shown ?? 0).toBe(3);
  await page.evaluate(() => { window.location.hash = "#/?ship=276999004"; });
  await expect(card(page, "Ship 276999004")).toContainText("Digitraffic has had no report of it within the hour");
});
