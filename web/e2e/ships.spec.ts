import { expect, test, type Page, type Request } from "@playwright/test";
import { openGlobe, seriousProblems } from "./globe-helpers";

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
  await expect(page.locator("#layer-ships-asks")).toContainText(on ? "Turning this on asks meri.digitraffic.fi" : "Your browser is asking meri.digitraffic.fi");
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
