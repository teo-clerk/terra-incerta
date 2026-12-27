import { expect, test, type Page, type Request } from "@playwright/test";
import { card, openGlobe, seriousProblems } from "./globe-helpers";

// Finland's road cameras (fusion phase 8, stage 2), from the committed list (the real one, built by the job): nothing
// is asked of Digitraffic before a camera's card opens; then one view's picture, with no cookie and no referrer; a
// failed picture is said; a link turns the cameras on; the point card names the nearest camera.

const SWITCH = "Road cameras in Finland";
const PICTURES = /^https:\/\/weathercam\.digitraffic\.fi\//;
const INKOO = { id: "C01503", lat: 60.0537, lon: 23.9962, title: "Road 51, Inkoo" };

const drawn = (page: Page) => page.evaluate(() => window.__eoatlas!.camerasDrawn());

/** A small JPEG drawn by the browser itself, so no picture is kept in the repository. */
async function jpeg(page: Page): Promise<Buffer> {
  const bytes = await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 64; c.height = 36;
    const g = c.getContext("2d")!;
    g.fillStyle = "#567"; g.fillRect(0, 0, 64, 36);
    const blob = await new Promise<Blob>((done) => c.toBlob((b) => done(b!), "image/jpeg", 0.8));
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });
  return Buffer.from(bytes);
}

/** Answers the picture host as it does, for any origin; records each picture asked. */
async function servePictures(page: Page, { status = 200, takenMinAgo = 5 }: { status?: number; takenMinAgo?: number } = {}): Promise<Request[]> {
  const body = await jpeg(page);
  const asked: Request[] = [];
  await page.route(PICTURES, (route) => {
    const cors = { "access-control-allow-origin": "*" };
    asked.push(route.request());
    if (status !== 200) return route.fulfill({ status, body: "", headers: cors });
    return route.fulfill({ body, headers: { ...cors, "content-type": "image/jpeg", "last-modified": new Date(Date.now() - takenMinAgo * 60_000).toUTCString() } });
  });
  return asked;
}

async function camerasOn(page: Page) {
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  const box = page.locator("#drawer").getByLabel(SWITCH);
  await box.evaluate((e) => e.scrollIntoView({ block: "center" }));
  // The short line names the host and what it sees; the full sentence is in the row's disclosure.
  await expect(page.locator("#layer-cameras-asks")).toContainText("Opening a camera shows weathercam.digitraffic.fi your IP address");
  const card = page.locator("#drawer .layer-card", { has: page.locator("#layer-cameras") });
  await expect(card).toContainText("Opening a camera asks weathercam.digitraffic.fi for its newest picture");
  await box.check();
  await page.getByRole("button", { name: "Layers", exact: true }).click();
}

async function clickCamera(page: Page, id: string, lon: number, lat: number) {
  await page.evaluate(([x, y]) => window.__eoatlas!.lookFrom(x, y, 40), [lon, lat]);
  await expect.poll(async () => (await drawn(page))?.points.some((p) => p.id === `cam-${id}`) ?? false, { timeout: 30_000 }).toBe(true);
  const at = (await drawn(page))!.points.find((p) => p.id === `cam-${id}`)!;
  const box = (await page.locator(".cesium-widget canvas").boundingBox())!;
  await page.mouse.click(box.x + at.x, box.y + at.y);
}

test("road cameras ask Digitraffic nothing until a card opens, then one view's picture, with no cookie and no referrer", async ({ page }) => {
  const opened: string[] = [];
  page.on("request", (r) => { if (PICTURES.test(r.url())) opened.push(r.url()); });
  await openGlobe(page);
  const asked = await servePictures(page);
  await camerasOn(page);
  await expect.poll(async () => (await drawn(page))?.shown ?? 0, { timeout: 30_000 }).toBeGreaterThan(700);
  await expect(page.getByRole("region", { name: "Key for the road cameras" })).toContainText("of Fintraffic's road weather cameras.");
  await page.getByRole("button", { name: "Pause the clock" }).click();
  expect(opened).toEqual([]);

  await clickCamera(page, INKOO.id, INKOO.lon, INKOO.lat);
  const cam = card(page, INKOO.title);
  await expect(cam).toBeVisible();
  await expect(cam.getByRole("img", { name: /^The newest picture from road camera Road 51, Inkoo, view 1 of 3\.$/ })).toBeVisible();
  // In the first minutes after midnight UTC the picture was taken the day before, and the line names that day first.
  await expect(cam.getByText(/^Taken at (?:\d{1,2} [A-Z][a-z]{2} \d{4}, )?\d\d:\d\d UTC, [5-9] minutes ago, as Digitraffic's server says\./)).toBeVisible();
  expect(new URL(page.url()).hash).toBe(`#/?camera=${INKOO.id}`);
  await expect.poll(async () => (await drawn(page))?.selected).toBe(INKOO.id);
  expect(asked.map((r) => new URL(r.url()).pathname)).toEqual(["/C0150301.jpg"]);
  const headers = asked[0].headers();
  expect(headers.cookie).toBeUndefined();
  expect(headers.referer).toBeUndefined();
  // No header of its own: the real host refuses a CORS preflight, and Playwright answers preflights itself while
  // routing, so the header is checked here rather than by a refused preflight.
  expect((await asked[0].allHeaders())["digitraffic-user"]).toBeUndefined();

  // Another view asks for that view only; "Newest picture" asks again; nothing asks by itself.
  await cam.getByRole("radio", { name: "View 2" }).check();
  await expect(cam.getByRole("img", { name: /view 2 of 3\.$/ })).toBeVisible();
  // By keyboard, the button keeps its focus while the newest picture comes, and the picture's time is said.
  const newest = cam.getByRole("button", { name: "Newest picture" });
  await newest.focus();
  await newest.press("Enter");
  await expect(cam.getByRole("img", { name: /view 2 of 3\.$/ })).toBeVisible();
  await expect(cam.getByRole("status")).toContainText("as Digitraffic's server says.");
  await expect(newest).toBeFocused();
  await expect.poll(() => asked.map((r) => new URL(r.url()).pathname)).toEqual(["/C0150301.jpg", "/C0150302.jpg", "/C0150302.jpg"]);
  expect(seriousProblems()).toEqual([]);
});

test("a picture that does not come is said, and can be asked again; an old one says so first", async ({ page }) => {
  await page.route(PICTURES, (route) => route.fulfill({ status: 503, body: "", headers: { "access-control-allow-origin": "*" } }));
  await openGlobe(page, `/#/?camera=${INKOO.id}`);
  const cam = card(page, INKOO.title);
  await expect(cam).toBeVisible({ timeout: 30_000 });
  await cam.getByRole("button", { name: "Show its newest picture" }).click();
  await expect(cam.getByText("Digitraffic answered 503.")).toBeVisible();
  await page.unroute(PICTURES);
  await servePictures(page, { takenMinAgo: 150 });
  await cam.getByRole("button", { name: "Try again" }).click();
  // Between 00:00 and 02:30 UTC the picture was taken the day before, and the line names that day first.
  await expect(cam.getByText(/^An old picture: taken at (?:\d{1,2} [A-Z][a-z]{2} \d{4}, )?\d\d:\d\d UTC, 2 hours ago, as Digitraffic's server says\. The camera may be stopped\./)).toBeVisible();
});

test("a link to a camera turns the cameras on and flies there, and asks for its picture only once pressed", async ({ page }) => {
  const opened: string[] = [];
  page.on("request", (r) => { if (PICTURES.test(r.url())) opened.push(r.url()); });
  await openGlobe(page, `/#/?camera=${INKOO.id}`);
  const asked = await servePictures(page);
  const cam = card(page, INKOO.title);
  await expect(cam).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => (await drawn(page))?.shown ?? 0, { timeout: 30_000 }).toBeGreaterThan(700);
  await expect.poll(async () => (await drawn(page))?.selected).toBe(INKOO.id);
  await expect(cam.getByText("Opened from a link. Showing its picture asks weathercam.digitraffic.fi, which sees your IP address and which camera.")).toBeVisible();
  expect(opened).toEqual([]);
  // By keyboard: the press goes once used, and the keyboard's focus moves to the picture's own press.
  const show = cam.getByRole("button", { name: "Show its newest picture" });
  await show.focus();
  await show.press("Enter");
  await expect(cam.getByRole("img", { name: /view 1 of 3\.$/ })).toBeVisible();
  await expect(cam.getByRole("button", { name: "Newest picture" })).toBeFocused();
  expect(asked.map((r) => new URL(r.url()).pathname)).toEqual(["/C0150301.jpg"]);
  // Another view keeps the one live region and says the new view's time there.
  const status = cam.getByRole("status");
  await cam.getByRole("radio", { name: "View 3" }).check();
  await expect(cam.getByRole("img", { name: /view 3 of 3\.$/ })).toBeVisible();
  await expect(status).toHaveCount(1);
  await expect(status).toContainText("as Digitraffic's server says.");
});

test("a place in Finland offers the road cameras, then names the nearest, whose card opens by keyboard", async ({ page }) => {
  await openGlobe(page, "/#/?lat=60.0700&lon=24.0200&name=Near%20Inkoo");
  await servePictures(page);
  const point = page.getByRole("complementary");
  await expect(point.getByText("What is watching this place?")).toBeVisible({ timeout: 30_000 });
  await point.getByText("What is watching this place?").click();
  await expect(point.getByText("Finland’s road cameras are off.")).toBeVisible({ timeout: 30_000 });
  await point.getByRole("button", { name: "Turn them on" }).click();
  await expect(point.getByText("Road camera 2 km away: Road 51, Inkoo.")).toBeVisible({ timeout: 30_000 });
  await point.getByRole("button", { name: "Open its card" }).press("Enter");
  await expect(card(page, INKOO.title)).toBeVisible();
  expect(seriousProblems()).toEqual([]);
});
