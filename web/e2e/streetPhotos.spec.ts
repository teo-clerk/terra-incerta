import { expect, test, type Page, type Request } from "@playwright/test";
import { sampleAnswer, sampleFeature } from "../src/streetPhotos/sample";
import { openGlobe, seriousProblems } from "./globe-helpers";

// Street photos in the point card (fusion phase 8, stage 3), against a routed catalogue: nothing is asked of
// Panoramax before the press; the press sends the rounded point only; pictures come only from the allowed host and
// path, the full-size never; a photo naming IGN with its pictures elsewhere, and one from another instance, are
// links only; none found and a failed search are said.

const POINT = "/#/?lat=48.8599&lon=2.3451&name=Near%20the%20Louvre";
const SEARCH = /^https:\/\/api\.panoramax\.xyz\//;
const IGN_PICTURES = /^https:\/\/panoramax-storage-public-fast\.s3\.gra\.perf\.cloud\.ovh\.net\//;
const PANORAMAX_HOSTS = /panoramax|evil\.example\.org/;
const CORS = { "access-control-allow-origin": "*" };
const id = (n: number) => `${String(n).padStart(8, "0")}-1331-4b8a-adce-f2173f61ffc8`;
const laidOut = (i: string) => `${i.slice(0, 2)}/${i.slice(2, 4)}/${i.slice(4, 6)}/${i.slice(6, 8)}/${i.slice(9)}`;

const PHOTOS = sampleAnswer(
  sampleFeature({ id: id(1), collection: "pass-a", lat: 48.85992, lon: 2.34512, fov: 360 }),
  sampleFeature({ id: id(2), collection: "pass-b", lat: 48.86001, lon: 2.34519, fov: 70, azimuth: 200, datetime: "2024-09-01T16:05:00Z" }),
  sampleFeature({ id: id(3), collection: "pass-a", lat: 48.86010, lon: 2.34530 }),
  sampleFeature({ id: id(4), collection: "pass-c", lat: 48.85995, lon: 2.34500, via: "https://panoramax.openstreetmap.fr",
    pictures: "https://panoramax.openstreetmap.fr/derivates/", licence: "CC-BY-SA-4.0", fov: 65 }),
  sampleFeature({ id: id(5), collection: "pass-d", lat: 48.85985, lon: 2.34505, pictures: "https://evil.example.org/derivates/" }),
);

/** A small JPEG drawn by the browser itself, so no picture is kept in the repository. */
async function jpeg(page: Page): Promise<Buffer> {
  const bytes = await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 80; c.height = 60;
    const g = c.getContext("2d")!;
    g.fillStyle = "#8a7"; g.fillRect(0, 0, 80, 60);
    const blob = await new Promise<Blob>((done) => c.toBlob((b) => done(b!), "image/jpeg", 0.8));
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });
  return Buffer.from(bytes);
}

async function serveSearch(page: Page, answer: object | number): Promise<Request[]> {
  const asked: Request[] = [];
  await page.route(SEARCH, (route) => {
    asked.push(route.request());
    if (typeof answer === "number") return route.fulfill({ status: answer, body: "", headers: CORS });
    return route.fulfill({ body: JSON.stringify(answer), headers: { ...CORS, "content-type": "application/geo+json" } });
  });
  return asked;
}

async function servePictures(page: Page): Promise<string[]> {
  const body = await jpeg(page);
  const asked: string[] = [];
  await page.route(IGN_PICTURES, (route) => {
    asked.push(new URL(route.request().url()).pathname);
    return route.fulfill({ body, headers: { ...CORS, "content-type": "image/jpeg" } });
  });
  return asked;
}

async function openSection(page: Page) {
  const point = page.getByRole("complementary");
  const summary = point.getByText("Street photos of this place");
  await expect(summary).toBeVisible({ timeout: 30_000 });
  await summary.click();
  await expect(point.getByText(/^Finding street photos sends this point to Panoramax's catalogue \(api\.panoramax\.xyz\), which sees it, with 40 m around it, and your IP address\. For each photo shown, IGN's picture storage sees your IP address and which photo\.$/)).toBeVisible();
  return point;
}

test("street photos ask Panoramax nothing before the press, then send the rounded point and load only IGN's allowed pictures", async ({ page }) => {
  const contacted: string[] = [];
  page.on("request", (r) => { if (PANORAMAX_HOSTS.test(new URL(r.url()).host)) contacted.push(r.url()); });
  await openGlobe(page, POINT);
  const searched = await serveSearch(page, PHOTOS);
  const pictures = await servePictures(page);
  const point = await openSection(page);
  await page.waitForTimeout(500);
  expect(contacted).toEqual([]);
  expect(await page.locator('link[rel="preconnect"], link[rel="dns-prefetch"]').count()).toBe(0);

  // By keyboard: the press keeps its focus as the search runs and its result is said.
  const press = point.getByRole("button", { name: "Find street photos" });
  await press.focus();
  await press.press("Enter");
  await expect(point.locator(".street-photos").getByText("4 street photos within 40 m, one from each pass: 2 shown here, 2 given as links only.")).toBeVisible({ timeout: 30_000 });
  await expect(point.getByRole("button", { name: "Search again" })).toBeFocused();
  await expect(point.locator('.street-section [role="status"]')).toHaveText("4 street photos within 40 m, one from each pass: 2 shown here, 2 given as links only.");
  expect(searched.map((r) => r.url())).toEqual(["https://api.panoramax.xyz/api/search?place_position=2.3451,48.8599&place_distance=0-40&limit=12"]);
  expect(searched[0].headers().cookie).toBeUndefined();
  expect(searched[0].headers().referer).toBeUndefined();

  const thumbs = point.getByRole("list", { name: "Street photos shown here" }).getByRole("button");
  await expect(thumbs).toHaveCount(2);
  await expect(thumbs.first()).toHaveAccessibleName("8 May 2025, 3 m away. Street photo 1 of 2. Show it larger.");
  await expect(thumbs.first().locator("img")).toBeVisible();
  await expect.poll(() => [...pictures].sort()).toEqual([`/derivates/${laidOut(id(1))}/thumb.jpg`, `/derivates/${laidOut(id(2))}/thumb.jpg`]);

  await thumbs.first().click();
  await expect(thumbs.first()).toHaveAttribute("aria-current", "true");
  await expect(thumbs.first()).toHaveAccessibleName("8 May 2025, 3 m away. Street photo 1 of 2. Shown larger below.");
  await expect(thumbs.first()).toContainText("Shown larger");
  await expect(point.getByRole("img", { name: "Street photo 1 of 2, larger." })).toBeVisible();
  await expect(point.locator(".street-larger figcaption")).toContainText("Taken on 8 May 2025 at 09:22 UTC, 3 m from the point. A 360° photo, shown flat.");
  // Choosing the open one again asks nothing more while its picture is shown.
  await thumbs.first().click();
  await expect(point.locator(".street-larger figcaption")).toContainText("By A survey company and For a city · Licence Ouverte 2.0 (Etalab) · IGN's Panoramax (panoramax.ign.fr)");
  const open = point.getByRole("link", { name: "Open it on panoramax.ign.fr" });
  await expect(open).toHaveAttribute("href", `https://panoramax.ign.fr/#focus=pic&pic=${id(1)}`);
  await expect(open).toHaveAttribute("rel", "noopener noreferrer");
  await expect(open).toHaveAttribute("target", "_blank");
  await expect.poll(() => pictures.filter((p) => p.endsWith("/sd.jpg"))).toEqual([`/derivates/${laidOut(id(1))}/sd.jpg`]);

  // The other instance's photo and the one whose pictures were put elsewhere are links, their pictures never asked.
  await expect(point.getByRole("link", { name: "View it on panoramax.openstreetmap.fr" })).toHaveAttribute("href", `https://panoramax.openstreetmap.fr/#focus=pic&pic=${id(4)}`);
  await expect(point.getByRole("link", { name: "View it on panoramax.ign.fr" })).toHaveAttribute("href", `https://panoramax.ign.fr/#focus=pic&pic=${id(5)}`);
  await expect(point.getByRole("link", { name: "CC BY-SA 4.0" })).toHaveAttribute("rel", "noopener noreferrer");
  expect(contacted.filter((u) => !SEARCH.test(u) && !IGN_PICTURES.test(u))).toEqual([]);
  expect(contacted.filter((u) => /main-pictures|hd\.jpg/.test(u))).toEqual([]);
  // How sure names the instance shown, its terms and the day they were read, in their own words.
  await point.locator(".street-photos").getByText("How sure", { exact: true }).click();
  await expect(point.locator(".street-photos q")).toContainText("Ces données personnelles sont automatiquement floutées");
  await expect(point.locator(".street-photos").getByRole("link", { name: "terms" })).toHaveAttribute("href", "https://panoramax.ign.fr/api/pages/terms-of-service/fr");
  expect(seriousProblems()).toEqual([]);
});

test("no street photo near a point is a result, said as such", async ({ page }) => {
  await openGlobe(page, POINT);
  await serveSearch(page, sampleAnswer());
  const point = await openSection(page);
  await point.getByRole("button", { name: "Find street photos" }).click();
  await expect(point.locator(".street-photos").getByText("No street photos found within 40 m of this point.")).toBeVisible({ timeout: 30_000 });
  await expect(point.getByRole("button", { name: "Search again" })).toBeVisible();
  expect(seriousProblems()).toEqual([]);
});

test("a failed search is said, and a press asks again", async ({ page }) => {
  await openGlobe(page, POINT);
  await serveSearch(page, 503);
  const point = await openSection(page);
  await point.getByRole("button", { name: "Find street photos" }).click();
  await expect(point.locator(".street-photos").getByText("Panoramax answered 503.")).toBeVisible({ timeout: 30_000 });
  await page.unroute(SEARCH);
  const searched = await serveSearch(page, PHOTOS);
  await servePictures(page);
  await point.getByRole("button", { name: "Try again" }).click();
  await expect(point.locator(".street-photos").getByText("4 street photos within 40 m, one from each pass: 2 shown here, 2 given as links only.")).toBeVisible({ timeout: 30_000 });
  expect(searched).toHaveLength(1);
});
