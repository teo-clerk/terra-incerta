import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { stretch } from "../src/sentinel2/bands";
import { NDVI_RAMP, rampColour } from "../src/sentinel2/palette";
import { SEVERITY } from "../src/sentinel2/severity";
import { card, CORS, isoSecond, NOW_MS, openGlobe, searchFor, seriousProblems } from "./globe-helpers";

/** How long a streamed picture may take to be drawn. A hosted runner draws in software on two shared cores: there it
 * takes minutes, and every check still has to hold. */
const DRAWN_MS = process.env.CI ? 120_000 : 45_000;

// The live 10 m picture: the browser asks Earth Search for scenes, reads each one's cloud mask, then streams byte
// ranges of the chosen scene's true-colour file and drapes them on the globe. Every request is answered here from
// fixture COGs written in GDAL's layout (make s2-fixtures), so the test checks the bytes, the geometry and the words.

type Rgb = [number, number, number];

/** The divider's place, from its spoken value, in percent of the globe's width. */
const dividerPercent = async (page: Page) =>
  Number((await page.getByRole("slider", { name: "Before and after divider" }).getAttribute("aria-valuetext"))!.match(/^(\d+) %/)![1]);
/** Where the middle of the fire's box (41.80–42.00° N, 12.35–12.65° E) is on screen, in percent of the globe's width. */
const boxMiddlePercent = (page: Page) => page.evaluate(() => {
  const p = window.__eoatlas!.pageXYOf(12.5, 41.9, 0);
  const c = document.querySelector(".cesium-widget canvas")!.getBoundingClientRect();
  return p ? ((p.x - c.left) / c.width) * 100 : Number.NaN;
});

const S2_PREFIX = "https://e84-earth-search-sentinel-data.s3.us-west-2.amazonaws.com/sentinel-2-c1-l2a/";
const STAC = "https://earth-search.aws.element84.com/v1/search";
type Role = "red" | "nir" | "nir08" | "swir22";
type Quadrant = "nw" | "ne" | "sw" | "se";
type Described = { centre: { lat: number; lon: number }; epsg: number; x0: number; y0: number;
  visual: { res: number; width: number; size: number }; scl: { res: number; width: number; size: { clear: number; cloudy: number } };
  bands: Record<Role, { file: string; res: number; width: number; size: number }>; reflectance: Record<Quadrant, Record<Role, number>>;
  scale: number; offset: number;
  after: { visual: number; scl: number; bands: Partial<Record<Role, number>>; burn_box_m: [number, number, number, number]; burnt: Record<Role, number> };
  seam: Record<"east" | "west", { epsg: number; x0: number; y0: number; rgb: Rgb; edge_m: number; visual: number; scl: number }> };
const SCENE = JSON.parse(readFileSync("e2e/fixtures/s2/scene.json", "utf8")) as Described;
const DAY_MS = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A pass at 10:09 UTC some days ago, as Sentinel-2 passes over Rome. */
function passDaysAgo(days: number): Date {
  const d = new Date(NOW_MS - days * DAY_MS);
  // With milliseconds, as the catalogue gives them: a clock set to this moment must not read as just before it.
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 10, 9, 9, 59));
}
const CLOUDY = passDaysAgo(3), CLEAR = passDaysAgo(6);
const ymd = (d: Date) => d.toISOString().slice(0, 10).replaceAll("-", "");
type Kind = "clear" | "cloudy" | "after" | "seam-east" | "seam-west";
/** The seam's western tile is T32TQM, in the zone west of Rome's; every other scene is T33TTG. */
const tileOf = (kind: Kind) => (kind === "seam-west" ? "32TQM" : "33TTG");
const idOf = (d: Date, kind: Kind = "clear") => `S2C_T${tileOf(kind)}_${ymd(d)}T100136_L2A`;
const formatDate = (d: Date) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;

/** The bands each kind of scene has: the clear one all four, the scene after the fire three, the cloudy one none. */
const bandsOf = (kind: Kind) => Object.entries(SCENE.bands).flatMap(([role, b]) => {
  if (kind === "cloudy" || kind.startsWith("seam")) return [];
  if (kind === "clear") return [[role, b.size] as const];
  const size = SCENE.after.bands[role as Role];
  return size === undefined ? [] : [[role, size] as const];
});

/** The file sizes and grid of a kind of scene: the seam's two tiles each have their own. */
function layoutOf(kind: Kind) {
  if (kind === "seam-east" || kind === "seam-west") {
    const t = SCENE.seam[kind === "seam-east" ? "east" : "west"];
    return { epsg: t.epsg, x0: t.x0, y0: t.y0, visual: t.visual, scl: t.scl };
  }
  const after = kind === "after";
  return { epsg: SCENE.epsg, x0: SCENE.x0, y0: SCENE.y0, visual: after ? SCENE.after.visual : SCENE.visual.size,
    scl: after ? SCENE.after.scl : SCENE.scl.size[kind === "cloudy" ? "cloudy" : "clear"] };
}

function item(taken: Date, kind: Kind) {
  const tile = tileOf(kind), at = layoutOf(kind);
  const dir = `${S2_PREFIX}${tile.slice(0, 2)}/${tile[2]}/${tile.slice(3)}/${taken.getUTCFullYear()}/${taken.getUTCMonth() + 1}/${idOf(taken, kind)}`;
  const asset = (file: string, res: number, width: number, size: number) => ({
    href: `${dir}/${file}.tif`, type: "image/tiff; application=geotiff; profile=cloud-optimized",
    "proj:shape": [width, width], "proj:transform": [res, 0, at.x0, 0, -res, at.y0], "raster:bands": [{ nodata: 0 }], "file:size": size,
  });
  const { lat, lon } = SCENE.centre;
  return {
    type: "Feature", id: idOf(taken, kind),
    geometry: { type: "Polygon", coordinates: [[[lon - 0.25, lat - 0.19], [lon + 0.25, lat - 0.19], [lon + 0.25, lat + 0.19], [lon - 0.25, lat + 0.19], [lon - 0.25, lat - 0.19]]] },
    properties: { datetime: taken.toISOString(), platform: "sentinel-2c", "eo:cloud_cover": kind === "cloudy" ? 88 : 4, "proj:epsg": at.epsg,
      "grid:code": `MGRS-${tile}`, "s2:datatake_id": `GS2C_${ymd(taken)}T100141_011246_N05.13` },
    assets: {
      visual: asset("TCI", SCENE.visual.res, SCENE.visual.width, at.visual),
      scl: asset("SCL", SCENE.scl.res, SCENE.scl.width, at.scl),
      // The cloudy scene is never drawn, so it lists no bands.
      ...Object.fromEntries(bandsOf(kind).map(([role, size]) => {
        const b = SCENE.bands[role as Role];
        return [role, { ...asset(b.file, b.res, b.width, size), "raster:bands": [{ nodata: 0, data_type: "uint16", scale: SCENE.scale, offset: SCENE.offset }] }];
      })),
    },
  };
}

type Mode = { stac: "ok" | "fail"; s3: "ranges" | "whole" };
type Served = { mode: Mode; requests: string[]; files: string[]; bytes: number; searches: unknown[] };

/** Earth Search and the bucket, answered from the fixtures: each search with the scenes inside its time window,
 * newest first, and each response's bytes counted. */
async function serveSentinel2(page: Page, mode: Mode = { stac: "ok", s3: "ranges" },
  scenes: [Date, Kind][] = [[CLOUDY, "cloudy"], [CLEAR, "clear"]]): Promise<Served> {
  const served: Served = { mode, requests: [], files: [], bytes: 0, searches: [] };
  page.on("request", (r) => { if (r.url().startsWith(STAC) || r.url().startsWith(S2_PREFIX)) served.requests.push(r.url()); });
  await page.route(`${STAC}**`, async (route) => {
    const search = route.request().postDataJSON() as { datetime: string };
    served.searches.push(search);
    if (served.mode.stac === "fail") return route.fulfill({ status: 500, body: "", headers: CORS });
    const [from, to] = search.datetime.split("/").map((t) => Date.parse(t));
    const inside = scenes.filter(([d]) => d.getTime() >= from && d.getTime() <= to).sort(([a], [b]) => b.getTime() - a.getTime());
    return route.fulfill({ json: { type: "FeatureCollection", features: inside.map(([d, k]) => item(d, k)) }, headers: CORS });
  });
  await page.route(`${S2_PREFIX}**`, async (route) => {
    const url = route.request().url();
    const kind = scenes.find(([d, k]) => url.includes(idOf(d, k)))?.[1] ?? "clear";
    const file = `${kind}/${url.split("/").at(-1)}`;
    served.files.push(file);
    const body = readFileSync(`e2e/fixtures/s2/${file}`);
    if (served.mode.s3 === "whole") return route.fulfill({ status: 200, body, headers: { ...CORS, "content-type": "image/tiff" } });
    const [, a, b] = /bytes=(\d+)-(\d+)/.exec((await route.request().headerValue("range")) ?? "")!.map(Number);
    const part = body.subarray(a, Math.min(b, body.length - 1) + 1);
    served.bytes += part.length;
    return route.fulfill({ status: 206, body: part,
      headers: { ...CORS, "content-type": "image/tiff", "content-range": `bytes ${a}-${a + part.length - 1}/${body.length}` } });
  });
  return served;
}

function hue([r, g, b]: Rgb): string {
  if (r > b + 60 && g > b + 60 && Math.abs(r - g) < 60) return "yellow";
  if (r > g + 30 && r > b + 30) return "red";
  if (g > r + 30 && g > b + 30) return "green";
  if (b > r + 30 && b > g + 30) return "blue";
  return `other ${r},${g},${b}`;
}
const colourAt = (page: Page, dLat: number, dLon: number) => page.evaluate(([lon, lat]) => window.__eoatlas!.pixelAt(lon, lat),
  [SCENE.centre.lon + dLon, SCENE.centre.lat + dLat]).then((c) => (c ? hue(c) : "off screen"));

test("a place's newest clear Sentinel-2 picture streams onto the globe, north up, counted to the byte", async ({ page }) => {
  const served = await serveSentinel2(page);
  await openGlobe(page);
  await searchFor(page, "Rome");
  const point = card(page, /^Rome/);
  // What is sent is said beside the button in a sentence, and in full one press below it.
  await expect(point.getByText(/sends a box about 20 km across around here,\s+and your IP address, to Element 84 and Amazon\./)).toBeVisible();
  await point.getByText("What exactly is sent").click();
  await expect(point.getByText("Element 84 Earth Search receives a box about 20 km across (41.80–42.00° N, 12.35–12.65° E); it and Amazon's archive see your IP address, as any site does, and the archive sees which parts of the picture you look at.")).toBeVisible();
  expect(served.requests, "nothing is asked before the visitor asks").toEqual([]);

  await point.getByRole("button", { name: "See it at 10 m" }).click();
  // The newest scene is cloudy over Rome by its own mask, so the one before it is chosen.
  await expect(point.getByText(`Sentinel-2C · ${formatDate(CLEAR)} · 10:09 UTC`)).toBeVisible();
  await expect(point.getByText(/[5-7]\.\d days ago · 9[5-7] % of this view clear in the scene's own cloud mask/)).toBeVisible();
  await expect(point.getByText(/each place you open now sends a box about 20 km across/)).toBeVisible();
  expect(served.searches[0]).toMatchObject({ collections: ["sentinel-2-c1-l2a"], bbox: [12.35, 41.8, 12.65, 42] });

  // Flown in, the four planted quadrants are where they belong: the picture is north up and not mirrored.
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.cameraHeightKm())).toBeLessThan(60);
  await expect.poll(() => colourAt(page, 0.03, -0.04), { timeout: DRAWN_MS }).toBe("red");
  expect(await colourAt(page, 0.03, 0.04)).toBe("green");
  expect(await colourAt(page, -0.03, -0.04)).toBe("blue");
  expect(await colourAt(page, -0.03, 0.04)).toBe("yellow");

  // Every byte the page counts is a byte the archive sent, and the cloudy scene's picture was never read.
  await expect.poll(async () => (await page.evaluate(() => window.__eoatlas!.sceneStats().bytes)) === served.bytes && served.bytes > 0).toBe(true);
  expect(served.files).not.toContain("cloudy/TCI.tif");
  expect(served.files).toContain("cloudy/SCL.tif");
  await expect(point.getByText(/streamed out of 152 kB in 2 files · \d+ tiles drawn in your browser/)).toBeVisible();

  // The picture follows the clock: before the moment it was taken, it is not drawn.
  await page.evaluate(() => window.__eoatlas!.jumpDays(-10));
  await expect(point.getByText("Hidden while the clock is before the moment it was taken.")).toBeVisible();
  await point.getByRole("button", { name: "Go to that moment" }).click();
  await expect(point.getByText("Hidden while the clock is before the moment it was taken.")).toHaveCount(0);
  await expect.poll(() => colourAt(page, 0.03, -0.04)).toBe("red");
});

test("two tiles of one pass in two UTM zones are joined at their seam with no gap, and the wider view asks for a box three times across", async ({ page }) => {
  const SEAM_DAY = passDaysAgo(4);
  const served = await serveSentinel2(page, undefined, [[SEAM_DAY, "seam-east"], [SEAM_DAY, "seam-west"], [CLEAR, "clear"]]);
  await openGlobe(page);
  await searchFor(page, "Rome");
  const point = card(page, /^Rome/);
  await point.getByRole("button", { name: "See it at 10 m" }).click();
  // The newest day's pass, though each of its tiles covers only part of the place, not the older whole scene.
  await expect(point.getByText(`Sentinel-2C · ${formatDate(SEAM_DAY)} · 10:09 UTC`)).toBeVisible();
  await expect(point.getByText(/Joined from the 2 neighbouring tiles of this pass that cover it\./)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.cameraHeightKm())).toBeLessThan(60);

  // West of the overlap the zone-32 tile; east of it, and the overlap itself, the zone-33 tile that covers more.
  const kmEast = 1 / (111.32 * Math.cos((SCENE.centre.lat * Math.PI) / 180));
  const at = (km: number) => page.evaluate(([lon, lat]) => window.__eoatlas!.pixelAt(lon, lat), [SCENE.centre.lon + km * kmEast, SCENE.centre.lat]);
  const { east, west } = SCENE.seam;
  // Each tile arrives on its own (later under load): wait for each side, as the end state must hold for both.
  await expect.poll(() => at(-6).then((c) => close(c, west.rgb)), { timeout: DRAWN_MS }).toBe(true);
  await expect.poll(() => at(4).then((c) => close(c, east.rgb)), { timeout: DRAWN_MS }).toBe(true);
  await expect.poll(() => at(-1).then((c) => close(c, east.rgb)), { timeout: DRAWN_MS }).toBe(true);
  // A row across the seam, from 5 km to 1 km west of the middle: every pixel is one tile, the other, or the blend of
  // the two where the top one's edge fades; nothing darker, which would be the globe or a black edge showing through.
  const [x0, x1] = await Promise.all([-5, -1].map((km) => page.evaluate(([lon, lat]) => window.__eoatlas!.pageXYOf(lon, lat, 0),
    [SCENE.centre.lon + km * kmEast, SCENE.centre.lat])));
  const strays = async () => {
    const row = await page.evaluate(([lon, lat, n]) => window.__eoatlas!.pixelRow(lon, lat, n), [SCENE.centre.lon - 5 * kmEast, SCENE.centre.lat, Math.round(x1!.x - x0!.x)]);
    return (row ?? []).filter((c) => !blendOf(c, west.rgb, east.rgb)).length + (row && row.length > 20 ? 0 : 1000);
  };
  await expect.poll(strays, { timeout: DRAWN_MS }).toBe(0);
  expect(served.files).toEqual(expect.arrayContaining(["seam-east/TCI.tif", "seam-west/TCI.tif"]));
  await expect.poll(async () => (await page.evaluate(() => window.__eoatlas!.sceneStats().bytes)) === served.bytes).toBe(true);

  // The wider view sends a box three times across; the planted tiles cover too little of it, so it says so and
  // offers the way back, which finds the joined picture again.
  const asked = served.searches.length;
  await point.getByRole("button", { name: "Wider view (60 km)" }).click();
  await expect(point.getByText(/clear enough over the 60 km around here/)).toBeVisible();
  const [w20, , e20] = (served.searches[0] as { bbox: number[] }).bbox, [w60, , e60] = (served.searches[asked] as { bbox: number[] }).bbox;
  // Three times across before both are snapped outward to 0.05° (0.75° against 0.30° here).
  expect((e60 - w60) / (e20 - w20)).toBeGreaterThan(2.2);
  await expect(point.getByText(/sends a box about 20 km across \(60 km for this one, widened\)/)).toBeVisible();
  await point.getByRole("button", { name: "Back to 20 km" }).click();
  await expect(point.getByText(/Joined from the 2 neighbouring tiles of this pass that cover it\./)).toBeVisible();
  await expect(point.getByText(/60 km for this one/)).toHaveCount(0);

  // Widened, then "Stop sending places": asked again, the place sends the 20 km box its consent text names.
  await point.getByRole("button", { name: "Wider view (60 km)" }).click();
  await expect(point.getByText(/clear enough over the 60 km around here/)).toBeVisible();
  await point.getByRole("button", { name: "Stop sending places" }).click();
  const before = served.searches.length;
  await point.getByRole("button", { name: "See it at 10 m" }).click();
  await expect(point.getByText(/Joined from the 2 neighbouring tiles of this pass that cover it\./)).toBeVisible();
  expect((served.searches[before] as { bbox: number[] }).bbox).toEqual((served.searches[0] as { bbox: number[] }).bbox);
});

/** The planted quadrants' centres, 4 km in from the scene's middle each way. */
const QUAD: Record<Quadrant, [number, number]> = { nw: [0.03, -0.04], ne: [0.03, 0.04], sw: [-0.03, -0.04], se: [-0.03, 0.04] };
const rgbAt = (page: Page, q: Quadrant) => page.evaluate(([lon, lat]) => window.__eoatlas!.pixelAt(lon, lat),
  [SCENE.centre.lon + QUAD[q][1], SCENE.centre.lat + QUAD[q][0]]);
/** A colour on the way from one tile's colour to the other's (as the top tile's fading edge draws), within ``tol``. */
function blendOf(got: Rgb, a: readonly number[], b: readonly number[], tol = 32): boolean {
  const d = b.map((v, i) => v - a[i]);
  const t = Math.min(1, Math.max(0, d.reduce((sum, v, i) => sum + v * (got[i] - a[i]), 0) / d.reduce((sum, v) => sum + v * v, 0)));
  return got.every((v, i) => Math.abs(v - (a[i] + t * d[i])) <= tol);
}

/** Drawn colours are the data's own (the ground atmosphere is off over the picture), under the translucent white and
 * violet of the satellites' painted swaths, which shift a channel by up to about 10 % of the way to the paint. */
const close = (got: Rgb | null, want: readonly number[], tol = 32) => !!got && got.every((v, i) => Math.abs(v - want[i]) <= tol);
const reflectanceOf = (q: Quadrant, role: Role) => SCENE.reflectance[q][role];
const ndviOf = (q: Quadrant) => (reflectanceOf(q, "nir") - reflectanceOf(q, "red")) / (reflectanceOf(q, "nir") + reflectanceOf(q, "red"));

test("the vegetation and infrared views colour the ground by its bands, hatch the cloud, and read the value under the cursor", async ({ page }) => {
  const served = await serveSentinel2(page);
  await openGlobe(page);
  await searchFor(page, "Rome");
  const point = card(page, /^Rome/);
  await point.getByRole("button", { name: "See it at 10 m" }).click();
  await expect(point.getByText(`Sentinel-2C · ${formatDate(CLEAR)} · 10:09 UTC`)).toBeVisible();
  await expect.poll(() => colourAt(page, 0.03, -0.04), { timeout: DRAWN_MS }).toBe("red");

  // Vegetation: each quadrant takes the key's colour for its NDVI.
  await point.getByRole("radio", { name: "Vegetation" }).check();
  for (const q of ["nw", "ne", "sw", "se"] as const) {
    await expect.poll(() => rgbAt(page, q).then((c) => close(c, rampColour(NDVI_RAMP.stops, ndviOf(q)))), { timeout: DRAWN_MS, message: q }).toBe(true);
  }
  expect(served.files).toEqual(expect.arrayContaining(["clear/B04.tif", "clear/B08.tif"]));
  await expect(page.getByRole("region", { name: /Key for the live Sentinel-2 picture, Vegetation/ })).toBeVisible();

  // The cloud the mask saw (7 km north-east of the middle) is hatched: light stripes, every few pixels, across a row
  // that is otherwise darker; a row of the same quadrant outside the cloud has no stripes.
  const kmEast = 1 / (111.32 * Math.cos((SCENE.centre.lat * Math.PI) / 180)), kmNorth = 1 / 111.32;
  const rowAt = (east: number, north: number) => page.evaluate(([lon, lat]) => window.__eoatlas!.pixelRow(lon, lat, 16),
    [SCENE.centre.lon + east * kmEast, SCENE.centre.lat + north * kmNorth]);
  const stripes = (row: Rgb[] | null) => (row ?? []).filter(([r, g, b]) => Math.min(r, g, b) > 150).length;
  // Polled: the hatch is drawn at the finest level, which can arrive after the quadrant colours above.
  await expect.poll(async () => stripes(await rowAt(7, 7)), { timeout: DRAWN_MS, message: "the cloud is hatched" }).toBeGreaterThan(0);
  const hatched = await rowAt(7, 7);
  expect(stripes(hatched), JSON.stringify(hatched)).toBeLessThan(12);
  expect(stripes(await rowAt(3, 3))).toBe(0);

  // The value under the cursor comes from the bytes already streamed.
  const at = await page.evaluate(([lon, lat]) => window.__eoatlas!.pageXYOf(lon, lat, 0), [SCENE.centre.lon + QUAD.nw[1], SCENE.centre.lat + QUAD.nw[0]]);
  const before = served.requests.length;
  await page.mouse.move(at!.x, at!.y);
  await expect(page.getByText(/NDVI 0\.80 · \d+ m pixel · vegetation, by the scene's mask/)).toBeVisible();
  await expect(point.getByText(/At the point/)).toBeVisible();
  expect(served.requests.length, "a reading never fetches").toBe(before);

  // Infrared: shortwave infrared, near-infrared and red as red, green and blue; the burn scar is brown-red.
  await point.getByRole("radio", { name: "Infrared" }).check();
  const infrared = (q: Quadrant) => [stretch(reflectanceOf(q, "swir22")), stretch(reflectanceOf(q, "nir08")), stretch(reflectanceOf(q, "red"))];
  for (const q of ["se", "nw"] as const) {
    await expect.poll(() => rgbAt(page, q).then((c) => close(c, infrared(q))), { timeout: DRAWN_MS, message: q }).toBe(true);
  }
  expect(served.files).toEqual(expect.arrayContaining(["clear/B12.tif", "clear/B8A.tif"]));
  await expect.poll(async () => (await page.evaluate(() => window.__eoatlas!.sceneStats().bytes)) === served.bytes).toBe(true);
  await expect(point.getByText(/streamed out of \d+ kB in 6 files/)).toBeVisible();
});

test("the picture abstains, naming the service, when the catalogue fails or the archive answers wholesale", async ({ page }) => {
  const served = await serveSentinel2(page, { stac: "fail", s3: "ranges" });
  await openGlobe(page);
  await searchFor(page, "Rome");
  const point = card(page, /^Rome/);
  await point.getByRole("button", { name: "See it at 10 m" }).click();
  await expect(point.getByRole("alert")).toHaveText(/The Sentinel-2 archive could not be read: the Sentinel-2 catalogue answered 500\. Nothing is shown rather than a guess\./);

  served.mode = { stac: "ok", s3: "whole" };
  await point.getByRole("button", { name: "Stop sending places" }).click();
  await point.getByRole("button", { name: "See it at 10 m" }).click();
  await expect(point.getByRole("alert")).toHaveText(/the archive answered 200, not 206 with the bytes asked for/);
  expect(served.files.length).toBeGreaterThan(0);

  // Asked again once the archive is back, the picture is found, and focus stays in the card.
  served.mode = { stac: "ok", s3: "ranges" };
  await point.getByRole("button", { name: "Try again" }).click();
  await expect(point.getByText(/Sentinel-2C · \d+ [A-Z][a-z]{2} \d{4} · 10:09 UTC/)).toBeVisible();
  await expect(point.getByRole("status").filter({ hasText: "Found a Sentinel-2C picture" })).toBeAttached();
});

/** A fire over the fixture scene, first reported eight days ago: the picture before it is the clear scene of 13 days
 * ago, and after it the newest is smoky (cloud to its mask) and the one five days ago shows a 4 km square burned. */
const BEFORE = passDaysAgo(13), AFTER = passDaysAgo(5), SMOKY = passDaysAgo(2);
const FIRE = {
  id: "EONET_9010", title: "Wildfire Test Hills, Lazio, Italy", categories: [{ id: "wildfires" }], sources: [{ id: "IRWIN", url: "https://irwin.doi.gov/observer/" }],
  geometry: [{ date: isoSecond(NOW_MS - 8 * DAY_MS), type: "Point", coordinates: [SCENE.centre.lon, SCENE.centre.lat], magnitudeValue: 4000, magnitudeUnit: "acres" }],
};
const [BW, BE, BS, BN] = SCENE.after.burn_box_m;
/** The burned square's centre, in degrees from the scene's middle. */
const BURN_AT: [number, number] = [((BS + BN) / 2000) / 111.32, ((BW + BE) / 2000) / (111.32 * Math.cos((SCENE.centre.lat * Math.PI) / 180))];
const rgbAtBurn = (page: Page) => page.evaluate(([lon, lat]) => window.__eoatlas!.pixelAt(lon, lat), [SCENE.centre.lon + BURN_AT[1], SCENE.centre.lat + BURN_AT[0]]);
const infraredOf = (r: Record<Role, number>) => [stretch(r.swir22), stretch(r.nir08), stretch(r.red)];

test("a fire's pictures before and after lie side by side under a divider the keyboard moves, and its burn is measured", async ({ page }) => {
  const served = await serveSentinel2(page, undefined, [[SMOKY, "cloudy"], [AFTER, "after"], [BEFORE, "clear"]]);
  await openGlobe(page, `/#/?event=eonet-${FIRE.id}`, { extraEvents: [FIRE] });
  const fire = card(page, FIRE.title);
  await expect(fire.getByRole("heading", { name: "Before and after at 10 m" })).toBeVisible();
  expect(served.requests, "nothing is asked before the visitor asks").toEqual([]);

  await fire.getByRole("button", { name: "See before and after at 10 m" }).click();
  await expect(fire.getByText(new RegExp(`^Sentinel-2C · ${formatDate(BEFORE)} · 9\\d % clear$`))).toBeVisible();
  await expect(fire.getByText(`Sentinel-2C · ${formatDate(AFTER)} · 100 % clear`)).toBeVisible();
  await expect(fire.getByText(/^8 days apart: 5 days before the first report and 3 days after it\./)).toBeVisible();
  // Two searches, after and before, each sending the same box and nothing more.
  expect(served.searches.map((b) => (b as { bbox: number[] }).bbox)).toEqual([[12.35, 41.8, 12.65, 42], [12.35, 41.8, 12.65, 42]]);
  expect(served.files).not.toContain("cloudy/B12.tif");

  // Flown in, in infrared: the burned square lies left of the divider, so it shows the picture before (leaves).
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.cameraHeightKm())).toBeLessThan(60);
  await expect.poll(() => rgbAtBurn(page).then((c) => close(c, infraredOf(SCENE.reflectance.nw))), { timeout: DRAWN_MS }).toBe(true);
  // The divider is a slider the card sends focus to: Home takes it to the far left, and the square shows the picture
  // after (a burn scar); its value names both sides' dates.
  const divider = page.getByRole("slider", { name: "Before and after divider" });
  await fire.getByRole("button", { name: "Move it with the keys" }).click();
  await expect(divider).toBeFocused();
  await expect(divider).toHaveAttribute("aria-valuetext", new RegExp(`^\\d+ %: before ${formatDate(BEFORE)} to the left, after ${formatDate(AFTER)} to the right$`));
  // It starts through the middle of the box on screen, wherever the card's flight framed it.
  await expect.poll(async () => Math.abs((await dividerPercent(page)) - (await boxMiddlePercent(page)))).toBeLessThanOrEqual(2);
  await page.keyboard.press("Home");
  await expect.poll(() => rgbAtBurn(page).then((c) => close(c, infraredOf(SCENE.after.burnt))), { timeout: DRAWN_MS }).toBe(true);
  await page.keyboard.press("End");
  await expect.poll(() => rgbAtBurn(page).then((c) => close(c, infraredOf(SCENE.reflectance.nw)))).toBe(true);

  // Burn severity: the square in Key and Benson's "high" colour; the cloud in the picture before is hatched.
  await fire.getByRole("radio", { name: "Burn severity" }).check();
  await expect(divider).toHaveCount(0);
  const high = SEVERITY.find((c) => c.label === "High")!;
  await expect.poll(() => rgbAtBurn(page).then((c) => close(c, high.rgb)), { timeout: DRAWN_MS }).toBe(true);
  const kmEast = 1 / (111.32 * Math.cos((SCENE.centre.lat * Math.PI) / 180)), kmNorth = 1 / 111.32;
  const cloudRow = () => page.evaluate(([lon, lat]) => window.__eoatlas!.pixelRow(lon, lat, 16), [SCENE.centre.lon + 7 * kmEast, SCENE.centre.lat + 7 * kmNorth]);
  // Polled for the same reason as the vegetation view's hatch: the finest tiles can land after the square's colour.
  await expect.poll(async () => ((await cloudRow()) ?? []).filter(([r, g, b]) => Math.min(r, g, b) > 150).length,
    { timeout: DRAWN_MS, message: "the cloud before is hatched" }).toBeGreaterThan(0);

  // The burned area, counted over the whole box: the planted 16 km², all of it high.
  await expect(fire.getByText(/^Burned, at any severity 1[5-7] km² of the 55\d km² box$/)).toBeVisible({ timeout: DRAWN_MS });
  await expect(fire.getByRole("row", { name: /^High 1[5-7] km²$/ })).toBeVisible();

  // The value under the cursor, from bytes already read.
  const at = await page.evaluate(([lon, lat]) => window.__eoatlas!.pageXYOf(lon, lat, 0), [SCENE.centre.lon + BURN_AT[1], SCENE.centre.lat + BURN_AT[0]]);
  const asked = served.requests.length;
  await page.mouse.move(at!.x, at!.y);
  await expect(page.getByText(/dNBR 1\.13 · High severity · \d+ m pixel/)).toBeVisible();
  expect(served.requests.length, "a reading never fetches").toBe(asked);
  await expect.poll(async () => (await page.evaluate(() => window.__eoatlas!.sceneStats().bytes)) === served.bytes).toBe(true);

  // Back to side by side: the divider is where it was left, at the far right (the thumb's centre stops half its width
  // short of the edge), so the square shows the picture before.
  await fire.getByRole("radio", { name: "Infrared" }).check();
  await expect(divider).toHaveAttribute("aria-valuetext", /^9\d %/);
  await expect.poll(() => rgbAtBurn(page).then((c) => close(c, infraredOf(SCENE.reflectance.nw))), { timeout: DRAWN_MS }).toBe(true);
});

// The wildfire story's 10 m chapters (fusion phase 6, stage 2) over the same fixture fire: they ask first, in the
// card's words; left unanswered the story waits and sends nothing; agreed, they show the pair at the box the card
// would send, then the planted burnt square as "high", with the burned area by class.
const HOUR = 3_600_000;
const STORY_FIRES = {
  feed: "fires", version: 1, generated: isoSecond(NOW_MS - 30 * 60_000), true_at: isoSecond(Math.floor((NOW_MS - HOUR) / 60_000) * 60_000),
  source: "NASA FIRMS active fires, the last 24 hours", licence: "NASA supports full and open sharing of data",
  attribution: "Active fire data: NASA FIRMS (LANCE, ESDIS)", partial: [],
  records: {
    base: isoSecond(Math.floor((NOW_MS - 6 * HOUR) / 60_000) * 60_000), grid_deg: 0.05, detections: 3, fires: 1,
    id: ["f14001"], lat: [-19.0], lon: [122.3], span_km: [1.0], area_km: [0], n: [3], frp_max: [9.0], frp_sum: [20.0], first: [0], last: [200], sats: [1], night: [0],
  },
};

async function playFireStory(page: Page) {
  await page.route("**/data/feeds/fires.json", (route) => route.fulfill({ json: STORY_FIRES }));
  await openGlobe(page, "/#/", { extraEvents: [FIRE] });
  const offer = page.getByRole("region", { name: "Today's story" });
  await expect(offer).toContainText(FIRE.title);
  await offer.getByRole("button", { name: "Play the story" }).click();
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.story()?.phase)).toBe("ready");
  const panel = page.getByRole("region", { name: `Story: ${FIRE.title}` });
  await expect(panel).toBeVisible();
  return panel;
}
const storyNow = (page: Page) => page.evaluate(() => window.__eoatlas!.story());

test("a wildfire's story asks before its 10 m chapters, in the card's words; unattended it waits and sends nothing, and ending it there sends nothing", async ({ page }) => {
  const served = await serveSentinel2(page, undefined, [[SMOKY, "cloudy"], [AFTER, "after"], [BEFORE, "clear"]]);
  const panel = await playFireStory(page);
  expect((await storyNow(page))!.chapters).toEqual(["Where it was first reported", "Heat seen from orbit", "Before and after, at 10 m", "How badly it burned"]);
  await page.evaluate(() => window.__eoatlas!.storyAct({ type: "chapter", index: 2 }));
  await expect(panel.getByRole("heading", { name: "Before and after, at 10 m" })).toBeVisible();
  await expect(panel).toContainText("Element 84 Earth Search receives a box about 20 km across around its last report (41.80–42.00° N, 12.35–12.65° E) and the two date ranges");
  await expect(panel.getByRole("button", { name: "Show the pictures" })).toBeVisible();
  // Playing, but its time stands still at the question: Play cannot walk past it.
  await expect.poll(async () => (await storyNow(page))!.gate).toBe("consent");
  const at = (await storyNow(page))!.elapsedSec;
  expect((await storyNow(page))!.playing).toBe(true);
  await page.waitForTimeout(1500);
  expect((await storyNow(page))!.elapsedSec).toBe(at);
  await panel.getByRole("button", { name: "Pause the story" }).click();
  await panel.getByRole("button", { name: "Play the story" }).click();
  await page.waitForTimeout(500);
  expect((await storyNow(page))!.elapsedSec).toBe(at);
  // The next chapter asks too; nothing has gone to the archive.
  await panel.getByRole("button", { name: "Next chapter" }).click();
  await expect(panel.getByRole("heading", { name: "How badly it burned" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Show the pictures" })).toBeVisible();
  expect(served.requests).toEqual([]);
  await panel.getByRole("button", { name: "End the story here" }).click();
  await expect(panel).toBeHidden();
  expect(await storyNow(page)).toBeNull();
  // Longer than the pause before a search starts (START_DELAY_MS), so a search that slipped through would show.
  await page.waitForTimeout(1500);
  expect(served.requests).toEqual([]);
  expect(seriousProblems()).toEqual([]);
});

test("agreed, the story's 10 m chapters show the pair at the card's box, then the burnt square as high, with the area by class", async ({ page }) => {
  test.setTimeout(process.env.CI ? 400_000 : 150_000);
  const served = await serveSentinel2(page, undefined, [[SMOKY, "cloudy"], [AFTER, "after"], [BEFORE, "clear"]]);
  const panel = await playFireStory(page);
  await page.evaluate(() => window.__eoatlas!.storyAct({ type: "chapter", index: 2 }));
  await panel.getByRole("button", { name: "Show the pictures" }).click();
  await expect(panel.getByRole("button", { name: "Show the pictures" })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Pause the story" })).toBeFocused();
  // Agreed, the panel says what the chapter sends, as the card does after its yes, with the way to stop.
  await expect(panel).toContainText("This chapter sends Element 84 Earth Search a box about 20 km across around the fire's last report (41.80–42.00° N, 12.35–12.65° E)");
  await expect(panel.getByRole("button", { name: "Stop sending places" })).toBeVisible();
  // The same two searches as the card's, each sending the same box and nothing more.
  await expect.poll(() => served.searches.length).toBe(2);
  expect(served.searches.map((b) => (b as { bbox: number[] }).bbox)).toEqual([[12.35, 41.8, 12.65, 42], [12.35, 41.8, 12.65, 42]]);
  await expect(panel.getByText(new RegExp(`^Before: Sentinel-2C on ${formatDate(BEFORE)}, 9\\d % clear\\. After: Sentinel-2C on ${formatDate(AFTER)}, 100 % clear\\.`))).toBeVisible({ timeout: DRAWN_MS });
  // The clock goes to the picture after, so both are drawn; the camera flies down to the box; the divider is there.
  await expect.poll(async () => Math.abs((await page.evaluate(() => window.__eoatlas!.clockMs())) - AFTER.getTime())).toBeLessThanOrEqual(1);
  await expect.poll(() => page.evaluate(() => window.__eoatlas!.cameraHeightKm()), { timeout: DRAWN_MS }).toBeLessThan(60);
  await expect(page.getByRole("slider", { name: "Before and after divider" })).toBeVisible();
  // Framed beside the panel, off the globe's middle, the box still has the divider through its middle, so both
  // pictures show.
  await expect.poll(async () => Math.abs((await dividerPercent(page)) - (await boxMiddlePercent(page))), { timeout: DRAWN_MS }).toBeLessThanOrEqual(2);
  expect(await boxMiddlePercent(page)).toBeLessThan(45);
  await expect.poll(() => rgbAtBurn(page).then((c) => close(c, infraredOf(SCENE.reflectance.nw))), { timeout: DRAWN_MS }).toBe(true);

  // Severity: its time waits for the count, then the square is High and the area is given by class.
  await panel.getByRole("button", { name: "Next chapter" }).click();
  await expect(panel.getByRole("heading", { name: "How badly it burned" })).toBeVisible();
  await expect(page.getByRole("slider", { name: "Before and after divider" })).toHaveCount(0);
  const high = SEVERITY.find((c) => c.label === "High")!;
  await expect.poll(() => rgbAtBurn(page).then((c) => close(c, high.rgb)), { timeout: DRAWN_MS }).toBe(true);
  // High first; the square's edges add slivers of the other classes after it, as on the card.
  await expect(panel.getByText(/^Burned, at any severity: 1[5-7] km² of the 55\d km² box\. High 1[5-7] km²[,.]/)).toBeVisible({ timeout: DRAWN_MS });
  await expect.poll(async () => (await storyNow(page))!.gate, { timeout: DRAWN_MS }).toBeNull();
  // The live region said the chapter's text when it began; now it says only the count.
  await expect(page.getByRole("status").filter({ hasText: /^Burned, at any severity: 1[5-7] km² of the 55\d km² box\./ })).toHaveCount(1);

  // Ending the story takes the pictures away with it.
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect.poll(() => rgbAtBurn(page).then((c) => close(c, high.rgb))).toBe(false);
  expect(seriousProblems()).toEqual([]);
});

test("Stop sending places in the story withdraws the yes: the pictures go and the chapter asks again", async ({ page }) => {
  test.setTimeout(process.env.CI ? 400_000 : 120_000);
  const served = await serveSentinel2(page, undefined, [[SMOKY, "cloudy"], [AFTER, "after"], [BEFORE, "clear"]]);
  const panel = await playFireStory(page);
  await page.evaluate(() => window.__eoatlas!.storyAct({ type: "chapter", index: 2 }));
  await panel.getByRole("button", { name: "Show the pictures" }).click();
  await expect(page.getByRole("slider", { name: "Before and after divider" })).toBeVisible({ timeout: DRAWN_MS });
  await panel.getByRole("button", { name: "Stop sending places" }).click();
  await expect(panel.getByRole("button", { name: "Show the pictures" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Play the story" }).or(panel.getByRole("button", { name: "Pause the story" }))).toBeFocused();
  await expect(page.getByRole("slider", { name: "Before and after divider" })).toHaveCount(0);
  expect((await storyNow(page))!.gate).toBe("consent");
  // Back a chapter and on again: still asked, and nothing more sent.
  const sent = served.searches.length;
  await panel.getByRole("button", { name: "Previous chapter" }).click();
  await panel.getByRole("button", { name: "Next chapter" }).click();
  await expect(panel.getByRole("heading", { name: "Before and after, at 10 m" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Show the pictures" })).toBeVisible();
  await page.waitForTimeout(1500);
  expect(served.searches.length).toBe(sent);
  expect(seriousProblems()).toEqual([]);
});

test("a storm and an earthquake offer no 10 m picture, and say why", async ({ page }) => {
  const served = await serveSentinel2(page);
  await openGlobe(page, "/#/?event=eonet-EONET_9001");
  const storm = card(page, "Typhoon Testa");
  await expect(storm.getByRole("heading", { name: "No 10 m picture" })).toBeVisible();
  await expect(storm.getByText(/a storm is the tops of its clouds/)).toBeVisible();
  await page.goto("/#/?event=usgs-us9test1");
  const quake = card(page, /M 6\.2/);
  await expect(quake.getByText(/An earthquake seldom shows in a picture/)).toBeVisible();
  await expect(quake.getByRole("link", { name: "the Fringe counter in The Lab" })).toBeVisible();
  expect(served.requests).toEqual([]);
});

test.afterAll(() => {
  const serious = seriousProblems();
  expect(serious.map((p) => `${p.text} ${p.url}`), serious.map((p) => p.text).join("\n")).toEqual([]);
});

test("a fire with no picture in the archive since its first report says the archive lists none, not that none is clear", async ({ page }) => {
  const served = await serveSentinel2(page, undefined, [[BEFORE, "clear"]]);
  await openGlobe(page, `/#/?event=eonet-${FIRE.id}`, { extraEvents: [FIRE] });
  const fire = card(page, FIRE.title);
  await fire.getByRole("button", { name: "See before and after at 10 m" }).click();
  await expect(fire.getByText(/^The Sentinel-2 archive lists no picture of here taken since the first report yet/)).toBeVisible();
  await expect(fire.getByText(/is clear enough here yet/)).toHaveCount(0);
  // One search (after), answered empty: no picture file is read.
  expect(served.searches).toHaveLength(1);
  expect(served.files).toEqual([]);
});
