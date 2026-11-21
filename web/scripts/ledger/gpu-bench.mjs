// The GPU half of the Phase 5 gate (gpu-bench.worker.ts), on this machine's GPU, at desktop speed and with every
// thread of the page slowed four times (duty.mjs), into reports/s2_render.json under "gpu_prototype".
// Usage (from web/): node scripts/ledger/gpu-bench.mjs [--out ../reports/s2_render.json]
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = join(HERE, "..", "..");
const i = process.argv.indexOf("--out");
const OUT = i > 0 ? process.argv[i + 1] : join(WEB, "..", "reports", "s2_render.json");
const PORT = 4191;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const vite = spawn("npx", ["vite", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], { cwd: WEB, stdio: "ignore" });
for (let k = 0; k < 60; k++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/`)).ok) break; } catch { /* not yet */ } await wait(500); }
const server = await chromium.launchServer({ executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium", args: ["--use-angle=gl-egl", "--ignore-gpu-blocklist"] });
const root = server.process().pid;
const browser = await chromium.connect(server.wsEndpoint());
const renderers = () => {
  const parent = (pid) => { try { return Number((() => { const st = readFileSync(`/proc/${pid}/stat`, "utf8"); return st.slice(st.lastIndexOf(")") + 2).split(" ")[1]; })()); } catch { return -1; } };
  const under = (pid) => { for (let p = pid, n = 0; p > 1 && n < 12; p = parent(p), n++) if (p === root) return true; return false; };
  return readdirSync("/proc").filter((d) => /^\d+$/.test(d)).map(Number).filter((pid) => {
    try { return readFileSync(`/proc/${pid}/cmdline`, "utf8").includes("--type=renderer") && under(pid); } catch { return false; }
  });
};
const out = {};
try {
  for (const device of ["desktop", "phone"]) {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${PORT}/scripts/ledger/gpu-bench.html?tiles=0`);
    await page.waitForSelector("body[data-done]", { timeout: 120000 }); // compiles the modules once
    const duty = device === "phone" ? spawn("node", [join(HERE, "duty.mjs"), "4", "4", ...renderers().map(String)], { stdio: "inherit" }) : null;
    await page.goto(`http://127.0.0.1:${PORT}/scripts/ledger/gpu-bench.html?tiles=60`);
    await page.waitForSelector("body[data-done]", { timeout: 600000 });
    out[device] = await page.evaluate(() => window.__bench);
    duty?.kill("SIGTERM");
    await wait(300);
    console.log(device, JSON.stringify(out[device]));
    await page.close();
  }
  const ledger = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : {};
  ledger.gpu_prototype = { measured: new Date().toISOString().slice(0, 10), method: "scripts/ledger/gpu-bench.worker.ts: 60 made-up tiles per view after 5 to warm up, the same patches drawn by renderPlanes (CPU) and a WebGL2 prototype in the worker (OffscreenCanvas; upload, draw, readPixels, then the same edge padding); phone = every thread of the page slowed 4x by duty.mjs (the GPU process is not slowed)", ...out };
  writeFileSync(OUT, `${JSON.stringify(ledger, null, 1)}\n`);
} finally {
  await browser.close(); await server.close(); vite.kill();
}
