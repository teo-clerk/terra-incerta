import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { SHOWN_INSTANCES } from "../src/streetPhotos/instances";
import { searchUrl } from "../src/streetPhotos/search";
import { openGlobe } from "./globe-helpers";

// What the landing page costs (fusion phase 4, stage 0): phase 3 grew it through static imports without a test noticing,
// so every family that phase 4 adds must be a lazy chunk. The landing page fetches no feed file and no family's code
// (the catalogue, launches, fires, floods, cyclones), and its own JavaScript stays within a budget a little above the 4,323 kB
// measured at 9655863 (Cesium's workers and assets, fetched from /cesium/, are not counted).

const APP_JS_BUDGET_BYTES = 4_350 * 1024;
const FAMILY_CHUNK = /\/assets\/(loadCatalogue|launches|fires|floods|perimeters|cyclones)[\w-]*\.js$/;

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

/** Every host the landing page may contact, written out rather than read from the registry, so a new host (a layer
 * that asks first, a family's feed) cannot reach the landing page without this list changing (fusion rule 3). */
// The site itself; the tile hosts About's privacy section names for opening the page (EOX, Terrascope, OpenStreetMap,
// NASA GIBS); Amazon's relief tiles; NASA EONET and the USGS for the live events.
const LANDING_HOSTS = new Set([
  "127.0.0.1:4173", "tiles.maps.eox.at", "wmts.terrascope.be", "tile.openstreetmap.org", "gibs.earthdata.nasa.gov",
  "s3.amazonaws.com", "eonet.gsfc.nasa.gov", "earthquake.usgs.gov",
]);

test("the landing page contacts only its known hosts, and never EUMETSAT's or Digitraffic's", async ({ page }) => {
  const hosts = new Set<string>();
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.protocol === "https:" || url.protocol === "http:") hosts.add(url.host);
  });
  await openGlobe(page);
  await page.waitForLoadState("networkidle");
  expect([...hosts].filter((h) => !LANDING_HOSTS.has(h)), "hosts contacted at landing that are not in the list").toEqual([]);
  expect(hosts.has("127.0.0.1:4173")).toBe(true);
  expect(hosts.has("view.eumetsat.int")).toBe(false);
  expect(hosts.has("meri.digitraffic.fi")).toBe(false);
  expect(hosts.has("weathercam.digitraffic.fi")).toBe(false);
  expect(hosts.has("api.panoramax.xyz")).toBe(false);
  expect(hosts.has("panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net")).toBe(false);
  // No early hand-shake with any host a later press would ask (privacy review, phase 8).
  expect(await page.locator('link[rel="preconnect"], link[rel="dns-prefetch"]').count()).toBe(0);
});

test("the built page's CSP lets in every host the registry's tiles come from, for pictures and readings", () => {
  const html = readFileSync("dist/index.html", "utf8");
  const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] ?? "";
  const sources = (directive: string) => csp.split(";").map((d) => d.trim().split(/\s+/)).find((d) => d[0] === directive) ?? [];
  const registry = JSON.parse(readFileSync("public/data/layers.json", "utf8")) as { layers: { tiles: { url?: string | null } }[] };
  const tiles = registry.layers.flatMap((l) => (l.tiles.url ? [new URL(l.tiles.url.replace(/\{[^}]+\}/g, "0"))] : []));
  expect(tiles.length).toBeGreaterThan(0);
  // A source is an origin, a path ending in "/" that the address's path must start with, or a path it must equal
  // (CSP matching; the query is not part of it).
  const lets = (directive: string, url: URL) => sources(directive).some((s) => {
    const at = `${url.origin}${url.pathname}`;
    return s === url.origin || (s.endsWith("/") ? at.startsWith(s) : s.startsWith(`${url.origin}/`) && at === s);
  });
  for (const url of tiles) {
    expect(lets("img-src", url), url.href).toBe(true);
    expect(lets("connect-src", url), url.href).toBe(true);
  }
  // The ships' feed (src/ships/feed.ts), asked once their switch is on, and nothing else of that host.
  expect(lets("connect-src", new URL("https://meri.digitraffic.fi/api/ais/v1/locations?from=1"))).toBe(true);
  expect(lets("connect-src", new URL("https://meri.digitraffic.fi/api/port-call/v1/ports"))).toBe(false);
  // A road camera's picture, by fetch only (its card turns it into a blob): never as an image source.
  expect(lets("connect-src", new URL("https://weathercam.digitraffic.fi/C0150301.jpg"))).toBe(true);
  expect(lets("img-src", new URL("https://weathercam.digitraffic.fi/C0150301.jpg"))).toBe(false);
  // Street photos: the search's path only, and each shown instance's pictures under its own path, by fetch only.
  expect(lets("connect-src", new URL(searchUrl(48.86, 2.35)))).toBe(true);
  expect(lets("connect-src", new URL("https://api.panoramax.xyz/api/collections/x/items"))).toBe(false);
  for (const i of SHOWN_INSTANCES) {
    const thumb = new URL(`${i.pictures}9a/47/98/35/1331-4b8a-adce-f2173f61ffc8/thumb.jpg`);
    expect(lets("connect-src", thumb), thumb.href).toBe(true);
    expect(lets("img-src", thumb), thumb.href).toBe(false);
  }
  expect(lets("connect-src", new URL("https://panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net/main-pictures/9a/47/98/35/1331-4b8a-adce-f2173f61ffc8.jpg"))).toBe(false);
});
