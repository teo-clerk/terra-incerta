// NETWORK: the live Sentinel-2 picture measured on the real archive, into reports/s2_render.json. For each case it
// asks for the picture as a visitor would, waits until the bytes settle, and keeps what the page measured itself
// (each tile's inflate and draw time in the worker, bytes, requests, file tiles inflated) and the page's frame
// times while the tiles came in. Desktop is 1440 × 900 as it is; the phone is 390 × 844 with touch, every thread of
// the page slowed four times by duty.mjs (Chrome's own throttle cannot slow a worker, where the drawing happens).
//
// Usage (from web/, after `npm run build`):
//   node scripts/ledger/s2-ledger.mjs --label baseline [--cases esrin,wide,fire] [--devices desktop,phone]
//        [--fire eonet-EONET_25827] [--repeat 3] [--out ../reports/s2_render.json]
// The run is stored under its label; runs with other labels already in the file are kept. With --repeat, each case
// runs that many times on fresh pages, and `pooled` gives each view's tiles over all of them: a 95th percentile is
// given only over MIN_N tiles or more (below that it is the slowest tile, and `max` says so). If the pinned fire has
// left NASA's feed, the newest open wildfire whose before and after pictures can be found is measured instead, and
// the run says which.

import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = join(HERE, "..", "..");
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const LABEL = arg("label", "run");
const OUT = arg("out", join(WEB, "..", "reports", "s2_render.json"));
const PORT = Number(arg("port", "4183"));
const WANT = arg("cases", "esrin,tamanrasset,wide,fire").split(",");
const DEVICES = arg("devices", "desktop,phone").split(",");
const FIRE = arg("fire", "eonet-EONET_25827");
const REPEAT = Number(arg("repeat", "1"));
if (!Number.isInteger(REPEAT) || REPEAT < 1) throw new Error(`--repeat wants a whole number of runs, not ${arg("repeat")}`);
/** Tiles below which a 95th percentile is not given: with fewer than 21, the rank that quantile() takes for it is the
 * slowest tile. */
const MIN_N = 21;
const EONET_FIRES = "https://eonet.gsfc.nasa.gov/api/v3/events?category=wildfires&status=open&limit=12";
const RATE = 4, QUANTUM_MS = 4;
const BASE = `http://127.0.0.1:${PORT}`;

const DEVICE = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
};

/** Each case: where it opens, what is pressed first, then the views measured in turn on the same page. */
const CASES = {
  esrin: { open: "#/?lat=41.8279&lon=12.6744&name=ESRIN", ask: "See it at 10 m", phases: ["True colour", "Vegetation", "Infrared"] },
  tamanrasset: { open: "#/?lat=22.79&lon=5.53&name=Tamanrasset", ask: "See it at 10 m", phases: ["True colour"] },
  wide: { open: "#/?lat=41.8279&lon=12.6744&name=ESRIN", ask: "See it at 10 m", phases: ["True colour", "Wider view (60 km)"], only: ["desktop"] },
  fire: { open: `#/?event=${FIRE}`, ask: "See before and after at 10 m", phases: ["Split", "Burn severity"] },
};
let fireUsed = { pinned: FIRE, used: FIRE };

const quantile = (xs, q) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : null; };
const round = (x, d = 1) => (x === null || x === undefined ? null : Number(x.toFixed(d)));
const summary = (xs) => ({ n: xs.length, p50: round(quantile(xs, 0.5)), p95: xs.length >= MIN_N ? round(quantile(xs, 0.95)) : null,
  max: round(xs.length ? Math.max(...xs) : null), mean: round(xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null),
  ...(xs.length && xs.length < MIN_N ? { few: `${xs.length} tiles: no p95, max is the slowest` } : {}) });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function startPreview() {
  const child = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], { cwd: WEB, stdio: "ignore" });
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(BASE)).ok) return child; } catch { /* not yet */ }
    await wait(500);
  }
  child.kill();
  throw new Error("vite preview did not start");
}

/** The renderer processes of one browser: its descendants started as --type=renderer. */
function renderers(root) {
  const parent = (pid) => { try { return Number((() => { const st = readFileSync(`/proc/${pid}/stat`, "utf8"); return st.slice(st.lastIndexOf(")") + 2).split(" ")[1]; })()); } catch { return -1; } };
  const under = (pid) => { for (let p = pid, i = 0; p > 1 && i < 12; p = parent(p), i++) if (p === root) return true; return false; };
  return readdirSync("/proc").filter((d) => /^\d+$/.test(d)).map(Number).filter((pid) => {
    try { return readFileSync(`/proc/${pid}/cmdline`, "utf8").includes("--type=renderer") && under(pid); } catch { return false; }
  });
}

/** Slows every renderer of the browser while ``work`` runs (the phone), or nothing (the desktop). */
async function slowed(device, root, work) {
  if (device !== "phone") return work();
  const duty = spawn("node", [join(HERE, "duty.mjs"), String(RATE), String(QUANTUM_MS), ...renderers(root).map(String)], { stdio: "inherit" });
  try { return await work(); } finally { duty.kill("SIGTERM"); await wait(200); }
}

const FRAMES = () => {
  const w = window;
  if (!w.__ledger) {
    w.__ledger = { frames: [], long: [], last: 0 };
    const tick = (t) => { const L = w.__ledger; if (L.last) L.frames.push(t - L.last); L.last = t; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__ledger.long.push(e.duration); }).observe({ type: "longtask" }); } catch { /* none */ }
  }
  w.__ledger.frames = []; w.__ledger.long = [];
};

const stats = (page) => page.evaluate(() => window.__eoatlas.sceneStats());

/** Waits until neither the bytes nor the tiles drawn have changed for ``quietMs``; returns when the first tile came. */
async function settle(page, t0, quietMs) {
  let last = "", changed = Date.now(), first = null;
  for (let i = 0; i < 600 && Date.now() - changed < quietMs; i++) {
    await wait(250);
    const s = await stats(page);
    const key = `${s.bytes}|${s.tiles?.tiles ?? 0}`;
    if (key !== last) { last = key; changed = Date.now(); }
    if (first === null && (s.tiles?.tiles ?? 0) > 0) first = Date.now() - t0;
  }
  return { firstTileMs: first, settledMs: changed - t0 };
}

async function press(page, label) {
  const radio = page.getByRole("radio", { name: label });
  if (await radio.count()) { await radio.check(); return; }
  await page.getByRole("button", { name: label }).click();
}

/** One phase: from the press to settled, with the tiles, bytes and frames counted for it alone. */
async function phase(page, device, root, label, ask = null) {
  const before = ask ? null : await stats(page);
  await page.evaluate(FRAMES);
  const t0 = Date.now();
  const timing = await slowed(device, root, async () => {
    if (ask) await ask.click();
    else await press(page, label);
    const quiet = device === "phone" ? 8000 : 5000;
    if (label.startsWith("Wider")) await page.waitForFunction(() => window.__eoatlas.sceneStats().state === "searching", null, { timeout: 10000 }).catch(() => {});
    await page.waitForFunction(() => ["ready", "none", "error"].includes(window.__eoatlas.sceneStats().state), null, { timeout: 180000 });
    return settle(page, t0, quiet);
  });
  const s = await stats(page);
  const frames = await page.evaluate(() => ({ frames: window.__ledger.frames, long: window.__ledger.long }));
  // A new session (the wider view) starts its counts afresh; a new view of the same session adds to them.
  const same = before && s.tiles && before.tiles && s.tiles.tiles >= before.tiles.tiles && !label.startsWith("Wider");
  const tilesBefore = same ? before.tiles.tiles : 0;
  const fresh = s.tiles ? s.tiles.tiles - tilesBefore : 0;
  const keep = (xs) => (fresh > 0 ? xs.slice(-Math.min(fresh, xs.length)) : []);
  return {
    view: label, state: s.state, budgetMB: round(s.budget / 2 ** 20),
    bytesMB: round((s.bytes - (same ? before.bytes : 0)) / 2 ** 20, 2), requests: s.requests - (same ? before.requests : 0),
    tiles: fresh, emptyTiles: (s.tiles?.empty ?? 0) - (same ? before.tiles.empty : 0),
    fileTiles: (s.tiles?.fileTiles ?? 0) - (same ? before.tiles.fileTiles : 0),
    inflations: (s.tiles?.inflations ?? 0) - (same ? before.tiles.inflations : 0),
    drawMs: summary(keep(s.tiles?.drawMs ?? [])), inflateMs: summary(keep(s.tiles?.inflateMs ?? [])),
    frameMs: summary(frames.frames), longTasks: { n: frames.long.length, totalMs: round(frames.long.reduce((a, b) => a + b, 0)) },
    ...timing,
    // Kept for pooling over repeats, then dropped before writing.
    samples: { draw: keep(s.tiles?.drawMs ?? []), inflate: keep(s.tiles?.inflateMs ?? []) },
  };
}

/** The open wildfires in NASA's feed, newest first, as the page's event links name them. */
async function currentFires() {
  try {
    const res = await fetch(EONET_FIRES, { headers: { "User-Agent": "eoatlas-ledger/0.1" } });
    const events = res.ok ? (await res.json()).events ?? [] : [];
    const newest = (e) => Math.max(0, ...(e.geometry ?? []).map((g) => Date.parse(g.date) || 0));
    return events.filter((e) => /^EONET_\d+$/.test(e.id) && newest(e) > 0).sort((a, b) => newest(b) - newest(a)).map((e) => `eonet-${e.id}`);
  } catch {
    return [];
  }
}

/** Each view's tiles over every repeat of a case on a device, with the long tasks of each repeat. */
function pool(cases) {
  const groups = new Map();
  for (const c of cases) {
    for (const p of c.phases ?? []) {
      const key = `${c.case}|${c.device}|${p.view}`;
      const g = groups.get(key) ?? { case: c.case, device: c.device, view: p.view, runs: 0, draw: [], inflate: [], long: [] };
      g.runs += 1; g.draw.push(...p.samples.draw); g.inflate.push(...p.samples.inflate); g.long.push(p.longTasks.totalMs);
      groups.set(key, g);
    }
  }
  return [...groups.values()].map((g) => ({ case: g.case, device: g.device, view: g.view, runs: g.runs, tiles: g.draw.length,
    drawMs: summary(g.draw), inflateMs: summary(g.inflate), longTaskMsPerRun: g.long }));
}

async function runCase(browser, root, name, device, repeat) {
  const c = name === "fire" ? { ...CASES.fire, open: `#/?event=${fireUsed.used}` } : CASES[name];
  const page = await browser.newPage(DEVICE[device]);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 200)); });
  await page.addInitScript(() => localStorage.setItem("eoatlas.first-run-seen", "1"));
  await page.goto(`${BASE}/${c.open}`);
  await page.waitForFunction(() => typeof window.__eoatlas?.sceneStats === "function", null, { timeout: 90000 });
  const ask = page.getByRole("button", { name: c.ask });
  try { await ask.waitFor({ timeout: 60000 }); } catch {
    await page.close();
    return { case: name, device, skipped: `no "${c.ask}" button (the event may have closed)` };
  }
  await wait(3000); // the globe's own first imagery, so the picture's frames are not the page's start-up
  const phases = [await phase(page, device, root, c.phases[0], ask)];
  for (const label of c.phases.slice(1)) {
    if (phases.at(-1).state !== "ready") break;
    phases.push(await phase(page, device, root, label, false));
  }
  const when = await page.locator(".scene-when, .pair-list").first().innerText().catch(() => "");
  await page.close();
  return { case: name, device, repeat, when: when.replace(/\s+/g, " ").slice(0, 160), phases, errors: errors.slice(0, 5) };
}

/** Settles which fire is measured: the pinned one, or else the newest open one whose pair is found (tried on the
 * desktop, not kept as a measurement); none when no fire has a pair. */
async function chooseFire(browser, root) {
  const first = await runCase(browser, root, "fire", "desktop", 0);
  if (!first.skipped && first.phases?.[0]?.state === "ready") return;
  for (const id of (await currentFires()).slice(0, 5)) {
    fireUsed = { pinned: FIRE, used: id, why: first.skipped ?? `the pinned fire's pair was ${first.phases?.[0]?.state}` };
    const r = await runCase(browser, root, "fire", "desktop", 0);
    if (!r.skipped && r.phases?.[0]?.state === "ready") return;
  }
  fireUsed = { pinned: FIRE, used: null, why: "no open wildfire had a before and after pair" };
}

async function machine(browser) {
  const page = await browser.newPage();
  const gpu = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return gl ? gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : null;
  });
  await page.close();
  return { cpu: cpus()[0]?.model, cores: cpus().length, browser: `Chromium ${browser.version()} (headless)`, gpu };
}

const preview = await startPreview();
const server = await chromium.launchServer({ executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium", args: ["--use-angle=gl-egl", "--ignore-gpu-blocklist"] });
const root = server.process().pid;
const browser = await chromium.connect(server.wsEndpoint());
try {
  const cases = [];
  // The fire is chosen once, before any device runs, so every device and repeat measures the same one.
  if (WANT.includes("fire")) await chooseFire(browser, root);
  for (let repeat = 1; repeat <= REPEAT; repeat++) {
    for (const name of WANT) {
      for (const device of DEVICES.filter((d) => !CASES[name].only || CASES[name].only.includes(d))) {
        const r = name === "fire" && fireUsed.used === null ? null : await runCase(browser, root, name, device, repeat);
        if (!r) continue;
        console.log(JSON.stringify({ ...r, phases: r.phases?.map(({ samples, ...p }) => p) }));
        cases.push(r);
      }
    }
  }
  const pooled = pool(cases);
  const written = cases.map((c) => ({ ...c, phases: c.phases?.map(({ samples, ...p }) => p) }));
  const ledger = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : {};
  ledger.machine = await machine(browser);
  ledger.runs = { ...(ledger.runs ?? {}), [LABEL]: { measured: new Date().toISOString().slice(0, 10), repeats: REPEAT, fire: fireUsed, pooled, cases: written } };
  writeFileSync(OUT, `${JSON.stringify(ledger, null, 1)}\n`);
} finally {
  await browser.close();
  await server.close();
  preview.kill();
}
