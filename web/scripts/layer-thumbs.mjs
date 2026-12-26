// The small pictures in the Layers drawer (docs/plans/2026-11-layer-picker.md, stage 1): each row photographed on this
// app's own globe, from a running build, with that row switched on and whatever would cover it switched off, so each
// picture shows what the app really draws. Writes public/data/thumbs/<id>.jpg and src/layers/thumbs.json (the day they
// were made and each row's file). The street map's picture is a drawing (public/data/thumbs/osm_reference.svg): its
// tiles' policy forbids keeping them, so it is never switched on here.
//
// Every row is checked before its picture is kept: a picture row must change at least MIN_CHANGED of its pixels when
// the row is switched on, a mark row must hold its marks, and no picture may hold another layer's mark (a satellite, an
// event, a fire). A row that fails stops the run and is named. The browser is barred from the hosts in BARRED (live
// aircraft, street tiles, street photos, Sentinel-2 scenes, road cameras): a request to one stops the run.
//
// The index is written after every row, so a run that stops keeps the rows it finished. Its day ("made") is the day of
// the last full run; a retake with ONLY keeps it, so the drawer never says the pictures are newer than they are.
//
// Usage (from web/, with a build served by `npx vite preview`): node scripts/layer-thumbs.mjs
//   THUMBS_FROM=http://127.0.0.1:4173   the build to photograph (this machine only)
//   ONLY=viirs_fires,wind               retake these rows; the others' pictures and entries are kept
// NETWORK: the build's own hosts for the rows photographed (NASA GIBS, EOX, Terrascope, EUMETView, Digitraffic's AIS).

import { chromium } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const FROM = process.env.THUMBS_FROM ?? "http://127.0.0.1:4173";
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",").map((s) => s.trim()).filter(Boolean)) : null;
const OUT = join(WEB, "public", "data", "thumbs");
const INDEX = join(WEB, "src", "layers", "thumbs.json");
const FEEDS = join(WEB, "public", "data", "feeds");
/** Rows whose tiles may not be kept: each has a drawing in place of a photograph. */
const DRAWINGS = ["osm_reference", "esri_world_imagery"];
const drawn = Object.fromEntries(DRAWINGS.map((id) => [id, `data/thumbs/${id}.svg`]));

const VIEW = { width: 1200, height: 900 };
/** One instant for every row whose data does not come from a committed feed: daylight over Africa and Europe, night
 * over the Americas' east, and a day the daily pictures have. */
const T0 = "2026-11-25T12:00:00Z";
const QUALITY = 74;
const MAX_BYTES = 11_500;
const MIN_CHANGED = 0.015;
/** A pixel counts as changed when one of its channels moves by more than this. */
const CHANNEL_STEP = 24;
/** How far from the middle of the view a picture may be cut, and the grid it is searched on (px). */
const REACH = 180;
const STEP = 12;
/** Kept between a picture's edge and another layer's mark; a satellite's name runs to its right. */
const MARK_PAD = 14;
const NAME_RUN = 140;
const BARRED = ["adsb.lol", "tile.openstreetmap.org", "server.arcgisonline.com", "ibasemaps-api.arcgis.com", "api.panoramax.xyz", "panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net",
  "earth-search.aws.element84.com", "e84-earth-search-sentinel-data.s3.us-west-2.amazonaws.com", "weathercam.digitraffic.fi"];
/** Every switch a row sets, with the state it gets unless the row says otherwise: the five on at landing (names off,
 * since they would cover every picture) and the sky. */
const BASE = { natural_earth: true, s2_cloudless_2016: true, esri_world_imagery: false, viirs_true_colour: true, black_marble_night: true, natural_earth_names: false, sky: false };
const BELOW_ONLY = { s2_cloudless_2016: false, viirs_true_colour: false, black_marble_night: false };

/** One line per row; each place is chosen for structure (a coast, relief, weather), since a desert or open murk passes
 * the change test yet reads as a blank square at 38 px. where: [lon, lat, km] (or sky: [ra, dec, fov]); clip: px at 1×; set: switches changed from BASE;
 * at: T0 (default), an ISO time, { feed, plusH } for a committed feed's time, or "live" (the clock only paused);
 * marks: the hook that lists the row's marks and how many the picture must hold (otherwise the picture must change). */
const ROWS = [
  { id: "natural_earth", where: [22, 39, 3000], set: BELOW_ONLY },
  { id: "s2_cloudless_2016", where: [-3, 40, 1500], set: { viirs_true_colour: false, black_marble_night: false } },
  { id: "s2_cloudless_2017", where: [12, 44, 1200], set: BELOW_ONLY },
  { id: "viirs_true_colour", where: [31.5, 31, 1000] },
  { id: "viirs_false_colour", where: [30, 25, 2500], set: { viirs_true_colour: false } },
  { id: "black_marble_night", where: [10, 48, 3000], at: "2026-11-25T22:00:00Z" },
  { id: "worldcover_2021", where: [6.8, 46.4, 1500] },
  { id: "viirs_brightness_temperature", where: [-10, 45, 3500] },
  { id: "viirs_fires", where: [21, 8, 2200] },
  { id: "aerosol_depth", where: [80, 25, 4000] },
  { id: "sea_temperature", where: [-68, 38, 5000] },
  { id: "sea_temperature_anomaly", where: [-150, 0, 8000] },
  { id: "goes_east_infrared", where: [-75, 10, 12000] },
  { id: "meteosat_0_infrared", where: [-20, 45, 6000] },
  { id: "meteosat_iodc_infrared", where: [70, -45, 6000] },
  { id: "rain_rate_30min", where: [100, 5, 5000] },
  { id: "rain_rate", where: [-30, 45, 6000] },
  { id: "sea_ice", where: [-40, 80, 5000] },
  { id: "snow_cover", where: [60, 55, 3500] },
  { id: "natural_earth_names", where: [10, 47, 1500] },
  { id: "sky", sky: [266.4, -28.9, 110] },
  { id: "wind", where: [-35, 45, 9000], at: { feed: "wind", plusH: 3 } },
  { id: "ships", where: [24.9, 60.1, 600], clip: 76, at: "live", marks: { hook: "shipsDrawn", least: 3 } },
  { id: "aircraft", where: [8.6, 50.0, 500], clip: 76, at: { feed: "aircraft", plusH: 0 }, marks: { hook: "aircraftDrawn", least: 2 } },
  { id: "gnss", where: [8.2, 50.3, 1500], at: { feed: "gnss", plusH: 0.25 } },
  { id: "cameras", where: [24.6, 60.25, 200], clip: 76, marks: { hook: "camerasDrawn", least: 3 } },
];
const CHROME = ".topbar, .hud-top, .hud-foot, .hud-foot *, .clock-dock, .zoom-plates, .credits, .invitation, .toast, .first-run, .drawer, .card { visibility: hidden !important; }";

const hostOf = (url) => { try { return new URL(url).hostname; } catch { return ""; } };
/** Every Panoramax instance is barred, not only the ones named above: the app knows several (instances.ts). */
const BARRED_WORD = "panoramax";
const isBarred = (host) => host.includes(BARRED_WORD) || BARRED.some((h) => host === h || host.endsWith(`.${h}`));

function clockTarget(at) {
  if (at === "live") return null;
  if (at === undefined) return Date.parse(T0);
  if (typeof at === "string") return Date.parse(at);
  const feed = JSON.parse(readFileSync(join(FEEDS, `${at.feed}.json`), "utf8"));
  return Date.parse(feed.true_at) + at.plusH * 3_600_000;
}

/** Waits until the globe's tiles have loaded and stayed loaded for a second; throws, naming the row, if they do not. */
async function settle(page, row, ms = 60_000) {
  const until = Date.now() + ms;
  await page.waitForTimeout(1500);
  let calm = 0;
  while (calm < 3) {
    if (Date.now() > until) throw new Error(`${row.id}: the globe's tiles did not finish loading within ${ms / 1000} s`);
    calm = (await page.evaluate(() => window.__eoatlas.tilesLoaded())) ? calm + 1 : 0;
    await page.waitForTimeout(400);
  }
}

/** Sets every switch named, the ones going off first; throws if one does not take. */
async function setSwitches(page, row, wanted) {
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await page.locator(".drawer").first().waitFor();
  const order = [...Object.entries(wanted).filter(([, on]) => !on), ...Object.entries(wanted).filter(([, on]) => on)];
  for (const [id, on] of order) {
    const box = page.locator(`#layer-${id}`);
    if ((await box.isChecked()) === on) continue;
    await box.scrollIntoViewIfNeeded();
    await page.locator(`label[for="layer-${id}"]`).first().click();
    if ((await box.isChecked()) !== on) throw new Error(`${row.id}: the ${id} switch did not turn ${on ? "on" : "off"}`);
  }
  await page.keyboard.press("Escape");
  await page.waitForTimeout(700);
}

async function openPage(browser, row, contacted, barred) {
  const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1, reducedMotion: "reduce", bypassCSP: true, serviceWorkers: "block" });
  await context.addInitScript(() => { try { localStorage.setItem("eoatlas.first-run-seen", "1"); } catch { /* private mode */ } });
  context.on("request", (r) => { const h = hostOf(r.url()); if (h) contacted.set(h, (contacted.get(h) ?? 0) + 1); });
  await context.route((url) => isBarred(url.hostname), (route) => { barred.push(`${row.id}: ${route.request().url()}`); return route.abort(); });
  const page = await context.newPage();
  await page.goto(`${FROM}/#/`);
  await page.waitForFunction(() => typeof window.__eoatlas?.tilesLoaded === "function", null, { timeout: 90_000 });
  await settle(page, row, 90_000);
  const pause = page.getByRole("button", { name: "Pause the clock" });
  if (await pause.count()) await pause.first().click();
  const target = clockTarget(row.at);
  if (target !== null) await page.evaluate((t) => window.__eoatlas.jumpDays((t - window.__eoatlas.clockMs()) / 86_400_000), target);
  return { context, page };
}

async function aim(page, row) {
  if (row.sky) await page.evaluate(([ra, dec, fov]) => window.__eoatlas.aimAtSky(ra, dec, fov, false), row.sky);
  else await page.evaluate(([lon, lat, km]) => window.__eoatlas.lookFrom(lon, lat, km), row.where);
}

/** The square searched for a picture: the middle of the view, REACH either way, plus half a picture. */
const regionOf = (clip) => {
  const half = REACH + clip / 2;
  return { x: VIEW.width / 2 - half, y: VIEW.height / 2 - half, width: 2 * half, height: 2 * half };
};

/** A plain shot of the searched square, the page's chrome hidden. */
async function regionShot(page, clip) {
  const style = await page.addStyleTag({ content: CHROME });
  await page.waitForTimeout(400);
  const png = await page.screenshot({ type: "png", clip: regionOf(clip) });
  await style.evaluate((el) => el.remove());
  return png.toString("base64");
}

/** Each candidate picture's share of changed pixels, from the shots of the searched square with the row off and on. */
async function changedShares(page, off, on, clip) {
  return page.evaluate(async ({ off, on, clip, step, reach, channel }) => {
    const pixels = async (b64) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const g = canvas.getContext("2d");
      g.drawImage(bitmap, 0, 0);
      return { w: bitmap.width, h: bitmap.height, data: g.getImageData(0, 0, bitmap.width, bitmap.height).data };
    };
    const [a, b] = await Promise.all([pixels(off), pixels(on)]);
    const w = a.w;
    const sum = new Uint32Array((w + 1) * (a.h + 1));
    for (let y = 0; y < a.h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const moved = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]));
        row += moved > channel ? 1 : 0;
        sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row;
      }
    }
    const at = (x, y) => sum[y * (w + 1) + x];
    const out = [];
    for (let dy = -reach; dy <= reach; dy += step) {
      for (let dx = -reach; dx <= reach; dx += step) {
        const x0 = reach + dx, y0 = reach + dy, x1 = x0 + clip, y1 = y0 + clip;
        out.push({ dx, dy, score: (at(x1, y1) - at(x0, y1) - at(x1, y0) + at(x0, y0)) / (clip * clip) });
      }
    }
    return out;
  }, { off, on, clip, step: STEP, reach: REACH, channel: CHANNEL_STEP });
}

/** Each candidate picture's count of the row's own marks, read from the row's hook (for ships, aircraft, cameras). */
async function markCounts(page, hook, clip) {
  return page.evaluate(({ hook, clip, step, reach, view }) => {
    const box = document.querySelector(".globe canvas").getBoundingClientRect();
    const points = (window.__eoatlas[hook]()?.points ?? []).map((p) => ({ x: box.left + p.x, y: box.top + p.y }));
    const inset = clip / 2 - 6;
    const out = [];
    for (let dy = -reach; dy <= reach; dy += step) {
      for (let dx = -reach; dx <= reach; dx += step) {
        const cx = view.width / 2 + dx, cy = view.height / 2 + dy;
        out.push({ dx, dy, score: points.filter((p) => Math.abs(p.x - cx) <= inset && Math.abs(p.y - cy) <= inset).length });
      }
    }
    return out;
  }, { hook, clip, step: STEP, reach: REACH, view: VIEW });
}

/** The candidates no other layer's mark (a satellite and its name, an event, a catalogue object, a fire) reaches into. */
async function clearOfMarks(page, candidates, clip) {
  return page.evaluate(({ candidates, clip, pad, run, view }) => {
    const box = document.querySelector(".globe canvas").getBoundingClientRect();
    const half = clip / 2;
    const reach = half * Math.SQRT2 + run + pad;
    return candidates.filter(({ dx, dy }) => {
      const cx = view.width / 2 + dx, cy = view.height / 2 + dy;
      return window.__eoatlas.marksNear(cx - box.left, cy - box.top, reach).every((m) => {
        const x = box.left + m.x, y = box.top + m.y;
        const right = m.kind === "satellite" ? run : pad;
        return x + right < cx - half || x - pad > cx + half || y + pad < cy - half || y - pad > cy + half;
      });
    });
  }, { candidates, clip, pad: MARK_PAD, run: NAME_RUN, view: VIEW });
}

/** The best candidate: the highest score, then the nearest the middle of the view. */
const best = (candidates) => [...candidates].sort((a, b) => b.score - a.score || Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy))[0];

/** Waits for the row's marks to be drawn (ships are drawn from reports heard during the visit); throws if too few. */
async function awaitMarks(page, row, ms = 120_000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const shown = await page.evaluate((hook) => window.__eoatlas[hook]()?.points.length ?? 0, row.marks.hook);
    if (shown >= row.marks.least * 3) return;
    await page.waitForTimeout(2000);
  }
  throw new Error(`${row.id}: fewer than ${row.marks.least * 3} marks were drawn within ${ms / 1000} s`);
}

/** Photographs one row; returns its file name and what proved it. */
async function capture(browser, row, contacted, barred) {
  const clip = row.clip ?? 152;
  const { context, page } = await openPage(browser, row, contacted, barred);
  try {
    const off = { ...BASE, ...(row.set ?? {}), [row.id]: false };
    await setSwitches(page, row, off);
    await aim(page, row);
    await settle(page, row);
    let candidates;
    if (row.marks) {
      await setSwitches(page, row, { [row.id]: true });
      await awaitMarks(page, row);
      await settle(page, row);
      candidates = await markCounts(page, row.marks.hook, clip);
    } else {
      const before = await regionShot(page, clip);
      await setSwitches(page, row, { [row.id]: true });
      await settle(page, row);
      await page.waitForTimeout(2500);
      candidates = await changedShares(page, before, await regionShot(page, clip), clip);
    }
    const clear = await clearOfMarks(page, candidates, clip);
    const chosen = best(clear);
    const enough = row.marks ? row.marks.least : MIN_CHANGED;
    if (!chosen || chosen.score < enough) {
      const top = best(candidates);
      throw new Error(`${row.id}: no picture clear of other marks shows the row (${clear.length} of ${candidates.length} clear; best ${chosen?.score ?? "none"}, best anywhere ${top?.score}, needed ${enough})`);
    }
    const style = await page.addStyleTag({ content: CHROME });
    await page.waitForTimeout(400);
    const file = `${row.id}.jpg`;
    const x = VIEW.width / 2 + chosen.dx - clip / 2, y = VIEW.height / 2 + chosen.dy - clip / 2;
    await page.screenshot({ path: join(OUT, file), type: "jpeg", quality: QUALITY, clip: { x, y, width: clip, height: clip } });
    await style.evaluate((el) => el.remove());
    const bytes = statSync(join(OUT, file)).size;
    if (bytes >= MAX_BYTES) throw new Error(`${row.id}: the picture is ${bytes} bytes, over ${MAX_BYTES}`);
    const proof = row.marks ? `${chosen.score} marks` : `${(chosen.score * 100).toFixed(1)} % changed`;
    return { file, bytes, proof, at: { dx: chosen.dx, dy: chosen.dy } };
  } finally {
    await context.close();
  }
}

function writeIndex(made, pictures) {
  const sorted = Object.fromEntries(Object.entries(pictures).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(INDEX, `${JSON.stringify({ made, pictures: sorted }, null, 2)}\n`);
  return sorted;
}

function readIndex() {
  if (!existsSync(INDEX)) return { made: "", pictures: {} };
  return JSON.parse(readFileSync(INDEX, "utf8"));
}

async function main() {
  // The capture turns the page's CSP off to hide the chrome: only ever for a build served from this machine.
  if (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(FROM).hostname)) throw new Error(`THUMBS_FROM must be a local preview, not ${FROM}`);
  const missing = DRAWINGS.filter((id) => !existsSync(join(OUT, `${id}.svg`)));
  if (missing.length) throw new Error(`a drawing is missing under public/data/thumbs/: ${missing.join(", ")}`);
  const unknown = ONLY ? [...ONLY].filter((id) => !ROWS.some((r) => r.id === id)) : [];
  if (unknown.length) throw new Error(`ONLY names rows this script does not photograph: ${unknown.join(", ")}`);
  mkdirSync(OUT, { recursive: true });
  const rows = ROWS.filter((r) => !ONLY || ONLY.has(r.id));
  const before = ONLY ? readIndex() : { made: "", pictures: {} };
  const made = (ONLY && before.made) || new Date().toISOString().slice(0, 10);
  const contacted = new Map();
  const barred = [];
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium",
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  let pictures = { ...before.pictures, ...drawn };
  try {
    for (const row of rows) {
      const started = Date.now();
      const shot = await capture(browser, row, contacted, barred);
      if (barred.length) throw new Error(`a barred host was asked for:\n  ${barred.join("\n  ")}`);
      pictures = { ...pictures, [row.id]: `data/thumbs/${shot.file}` };
      writeIndex(made, pictures);
      process.stdout.write(`THUMB ok ${row.id}: ${shot.bytes} B, ${shot.proof}, offset ${shot.at.dx},${shot.at.dy}, ${Math.round((Date.now() - started) / 1000)} s\n`);
    }
  } finally {
    await browser.close();
    const hosts = [...contacted.entries()].sort((a, b) => b[1] - a[1]).map(([h, n]) => `${h} (${n})`);
    process.stdout.write(`THUMB hosts: ${hosts.join(", ")}\n`);
  }
  const sorted = writeIndex(made, pictures);
  const total = Object.values(sorted).reduce((n, path) => n + statSync(join(WEB, "public", path)).size, 0);
  process.stdout.write(`THUMB done: ${Object.keys(sorted).length} pictures, ${total} B in all\n`);
}

main().catch((error) => {
  process.stderr.write(`THUMB failed: ${error.message}\n`);
  process.exit(1);
});
