// The site's share preview (public/og.png, 1200 × 630) and home-screen icon (public/apple-touch-icon.png, 180 × 180),
// drawn from the calm shell's tokens (src/styles/tokens.css) with the page's own face, Inter, and no imagery of anyone
// else's, so a shared link carries no licence of its own. Rendered by Chromium; run again after a change to the
// identity. Stage 6 of the calm shell replaces the preview with a screenshot of the landing globe.
//
// Usage (from web/): node scripts/brand-images.mjs

import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const INTER = readFileSync(join(WEB, "node_modules", "@fontsource-variable", "inter", "files", "inter-latin-opsz-normal.woff2")).toString("base64");

const T = { space: "#000000", surface: "#1c1c1e", label: "#f5f5f7", label2: "rgba(255, 255, 255, 0.68)", rim: "rgba(255, 255, 255, 0.09)",
  good: "#30d158", warn: "#ff9f0a", bad: "#ff8a80", radar: "#bfb4ff" };

/** The mark: the Earth half in sunlight and half in night, as the globe is drawn. */
const MARK = (size, colour = T.label) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.25" fill="none" stroke="${colour}" stroke-width="1.5"/><path d="M12 2.75a9.25 9.25 0 0 1 0 18.5z" fill="${colour}"/></svg>`;

/** Rows as the card shows them: a satellite, when it next images the place, and the word for how sure. */
const ROWS = [
  ["Sentinel-2C", "Today 10:09 UTC · in 2 h 14 min", "Scheduled", T.label2],
  ["Sentinel-1D", "Radar, day and night", "No pass in 72 h", T.label2],
  ["Landsat 9", "Orbit data 22.4 d old", "Cancelled", T.bad],
];

const page = (body, w, h) => `<!doctype html><html><head><style>
@font-face { font-family: "Inter"; src: url(data:font/woff2;base64,${INTER}) format("woff2"); font-weight: 100 900; }
* { box-sizing: border-box; margin: 0; }
html, body { width: ${w}px; height: ${h}px; overflow: hidden; background: ${T.space}; -webkit-font-smoothing: antialiased; }
.card { position: relative; width: ${w}px; height: ${h}px; padding: 60px 68px; display: flex; flex-direction: column; gap: 30px;
  background: radial-gradient(70% 90% at 92% 110%, #10233d 0%, ${T.space} 62%), ${T.space}; font-family: "Inter", sans-serif;
  font-optical-sizing: auto; color: ${T.label}; }
.brand { display: flex; align-items: center; gap: 14px; font-weight: 650; font-size: 30px; letter-spacing: -0.015em; }
.brand small { font-weight: 400; font-size: 22px; letter-spacing: -0.005em; color: ${T.label2}; margin-left: 8px; }
h1 { font-weight: 700; font-size: 62px; line-height: 1.06; letter-spacing: -0.035em; max-width: 900px; text-wrap: balance; }
.rows { margin-top: auto; display: flex; flex-direction: column; gap: 8px; padding: 14px; width: 760px; background: ${T.surface};
  border-radius: 22px; box-shadow: inset 0 1px 0 ${T.rim}; }
.row { display: grid; grid-template-columns: 200px 1fr auto; align-items: baseline; gap: 18px; padding: 12px 16px;
  background: rgba(255, 255, 255, 0.05); border-radius: 12px; font-size: 21px; }
.who { font-weight: 600; }
.when { color: ${T.label2}; font-variant-numeric: tabular-nums; }
.what { font-weight: 590; font-size: 19px; }
</style></head><body>${body}</body></html>`;

const og = page(`<div class="card">
  <div class="brand">${MARK(40)}<span>Terra Incerta</span><small>an observatory that says how sure it is</small></div>
  <h1>Everything that watches the Earth, and how sure each answer is.</h1>
  <div class="rows">${ROWS.map(([who, when, what, colour]) => `<div class="row"><span class="who">${who}</span><span class="when">${when}</span><span class="what" style="color:${colour}">${what}</span></div>`).join("")}</div>
</div>`, 1200, 630);

const icon = page(`<div style="width:180px;height:180px;display:grid;place-items:center;background:${T.space}">${MARK(112)}</div>`, 180, 180);

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium" });
try {
  for (const [html, w, h, out] of [[og, 1200, 630, "og.png"], [icon, 180, 180, "apple-touch-icon.png"]]) {
    const tab = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await tab.setContent(html);
    await tab.evaluate(() => document.fonts.ready);
    await tab.screenshot({ path: join(WEB, "public", out), clip: { x: 0, y: 0, width: w, height: h } });
    await tab.close();
  }
} finally {
  await browser.close();
}
