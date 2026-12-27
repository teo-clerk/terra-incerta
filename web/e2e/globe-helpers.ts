// Shared by the globe's end-to-end specs: the live feeds answered from fixtures dated relative to now, opening the
// globe as a visitor would, and the console problems every spec checks at the end.

import { expect, type Page, test } from "@playwright/test";
import { readFileSync } from "node:fs";

export type Problem = { text: string; url: string };
export const problems: Problem[] = [];
/** The layers listed on their own: a part (one satellite's disc) is drawn under its whole's row. */
export const LAYER_COUNT = (JSON.parse(readFileSync("public/data/layers.json", "utf8")) as { layers: { part_of?: string | null }[] }).layers
  .filter((l) => !l.part_of).length;
export const FLEET_COUNT = (JSON.parse(readFileSync("public/data/elements.json", "utf8")) as { satellites: unknown[] }).satellites.length;

/** More time for a long test than the usual 90 s of a computer with a graphics card. Never less than the config gives:
 * a hosted runner has 300 s (playwright.config.ts), which a limit written for a computer would cut. */
export const allowMs = (ms: number) => test.setTimeout(Math.max(ms, test.info().timeout));

export const HOUR_MS = 3_600_000;
export const NOW_MS = Date.now();
/** The storm's last report: four days ago at noon UTC, past every daily layer's publishing lag. */
export const STORM_LAST = (() => { const d = new Date(NOW_MS - 4 * 24 * HOUR_MS); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12); })();
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "26 Dec 2026", in UTC, as the page writes a day. */
export const utcDay = (ms: number) => { const d = new Date(ms); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
export const hhmm = (ms: number) => new Date(ms).toISOString().slice(11, 16);
/** A moment as the page writes it, for a RegExp: "23:20 UTC", with its own day before it once that is not today's, as
 * for a while after every midnight UTC. That the day is then given is pinned in src/feeds/state.test.ts. */
export const utcMoment = (ms: number) => `(?:${utcDay(ms)}, )?${hhmm(ms)} UTC`;
export const isoSecond = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

/** The live feeds, answered from fixtures dated relative to now, so no test depends on what NASA and USGS list today. */
export const FEEDS = {
  recent: { events: [
    { id: "EONET_9001", title: "Typhoon Testa", categories: [{ id: "severeStorms" }], sources: [{ id: "JTWC", url: "https://www.metoc.navy.mil/jtwc/jtwc.html" }],
      geometry: [
        { date: isoSecond(STORM_LAST - 48 * HOUR_MS), type: "Point", coordinates: [140, 12], magnitudeValue: 45, magnitudeUnit: "kts" },
        { date: isoSecond(STORM_LAST - 24 * HOUR_MS), type: "Point", coordinates: [137, 14], magnitudeValue: 65, magnitudeUnit: "kts" },
        { date: isoSecond(STORM_LAST), type: "Point", coordinates: [135, 15], magnitudeValue: 80, magnitudeUnit: "kts" },
      ] },
    { id: "EONET_9002", title: "Wildfire Test Ridge, Nye, Nevada", categories: [{ id: "wildfires" }], sources: [{ id: "IRWIN", url: "https://irwin.doi.gov/observer/" }],
      geometry: [{ date: isoSecond(NOW_MS - 30 * HOUR_MS), type: "Point", coordinates: [-117, 39], magnitudeValue: 900, magnitudeUnit: "acres" }] },
  ] },
  eruptions: { events: [
    { id: "EONET_9003", title: "Etna Volcano, Italy", categories: [{ id: "volcanoes" }], sources: [{ id: "SIVolcano", url: "https://volcano.si.edu/volcano.cfm?vn=211060" }],
      geometry: [{ date: "2025-02-01T00:00:00Z", type: "Point", coordinates: [14.999, 37.748] }] },
  ] },
  quakes: { type: "FeatureCollection", metadata: { generated: NOW_MS }, features: [
    { type: "Feature", id: "us9test1", geometry: { type: "Point", coordinates: [-70, -20, 25] },
      properties: { mag: 6.2, place: "30 km E of Testville", time: NOW_MS - 10 * HOUR_MS, tsunami: 0, magType: "mww", type: "earthquake",
        title: "M 6.2 - 30 km E of Testville", url: "https://earthquake.usgs.gov/earthquakes/eventpage/us9test1" } },
  ] },
};
export const CORS = { "access-control-allow-origin": "*" };

export async function serveFeeds(page: Page, { quakesDown = false, recentDown = false, extraEvents = [] as object[] } = {}) {
  const recent = { events: [...FEEDS.recent.events, ...extraEvents] };
  await page.route("https://eonet.gsfc.nasa.gov/**", (route) => {
    const volcanoes = route.request().url().includes("volcanoes");
    if (recentDown && !volcanoes) return route.fulfill({ status: 503, body: "", headers: CORS });
    return route.fulfill({ json: volcanoes ? FEEDS.eruptions : recent, headers: CORS });
  });
  await page.route("https://earthquake.usgs.gov/**", (route) =>
    (quakesDown ? route.fulfill({ status: 503, body: "", headers: CORS }) : route.fulfill({ json: FEEDS.quakes, headers: CORS })));
}

/** Open a plain point's card through the search box, as a visitor would. */
export async function searchFor(page: Page, name: string) {
  const box = page.getByRole("combobox", { name: "Search a place" });
  await box.fill(name);
  await expect(page.getByRole("option", { name: new RegExp(`^${name}`) }).first()).toBeVisible();
  await box.press("Enter");
}

/** The guided tour already taken, so the welcome stands at once. */
export const tourTaken = (page: Page) => page.addInitScript(() => { try { localStorage.setItem("eoatlas.tutorial-seen", "1"); } catch { /* private mode */ } });

/** ``firstRun``: a first visit, met by the welcome, its guided tour already taken; with ``tutorial`` too, a visit with
 * nothing remembered at all, which the tour meets first. */
export async function openGlobe(page: Page, hash = "/#/", { firstRun = false, tutorial = false, quakesDown = false, recentDown = false, extraEvents = [] as object[] } = {}) {
  await serveFeeds(page, { quakesDown, recentDown, extraEvents });
  // One list per test: a worker runs many tests, and a test that fails a file on purpose (fires, launches,
  // perimeters, wind) would otherwise leave its errors for whichever test runs next in the same worker.
  problems.length = 0;
  page.on("console", (m) => { if (m.type() === "error") problems.push({ text: m.text(), url: m.location().url }); });
  page.on("pageerror", (e) => problems.push({ text: e.message, url: "" }));
  if (!firstRun) await page.addInitScript(() => { try { localStorage.setItem("eoatlas.first-run-seen", "1"); } catch { /* private mode */ } });
  if (firstRun && !tutorial) await tourTaken(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(hash);
  await expect(page.locator(".cesium-widget canvas")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Search a place" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => typeof window.__eoatlas?.cameraHeightKm === "function")).toBe(true);
}

export const card = (page: Page, title: string | RegExp) => page.getByRole("complementary", { name: title });
/** The registry's tile hosts: third-party servers whose failures the layer card reports. */
const TILE_HOSTS = new Set((JSON.parse(readFileSync("public/data/layers.json", "utf8")) as { layers: { tiles: { url?: string }; with_key?: { url: string } | null }[] }).layers
  .flatMap((l) => [l.tiles.url, l.with_key?.url].flatMap((url) => (url ? [new URL(url.replace(/\{[^}]+\}/g, "0")).host] : []))));

/** A browser's CORS refusal of one of those servers' tiles (a tile answered without its CORS header). */
function tileCorsRefusal(text: string): boolean {
  const m = /^Access to (?:XMLHttpRequest|fetch|image) at '(https:\/\/[^/']+)\//.exec(text);
  return !!m && /blocked by CORS policy/.test(text) && TILE_HOSTS.has(new URL(m[1]).host);
}

/** Console errors that are the page's own fault: a third-party tile server failing is reported on the layer card
 * ("Tiles are failing to load"), not an app bug. The Sentinel-2 hosts are not tile hosts, so their failures count. */
export function seriousProblems(): Problem[] {
  const ownOrigin = (url: string) => url === "" || url.startsWith("http://127.0.0.1:");
  return problems.filter((p) => !/WebGL|GPU|swiftshader|favicon/i.test(p.text))
    .filter((p) => !(p.text.startsWith("Failed to load resource") && !ownOrigin(p.url)))
    .filter((p) => !tileCorsRefusal(p.text));
}
