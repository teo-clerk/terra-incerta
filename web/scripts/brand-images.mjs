// The site's share preview (public/og.png, 1200 × 630) and home-screen icon (public/apple-touch-icon.png, 180 × 180),
// drawn from the Departure Board tokens in DESIGN.md with the page's own fonts, and no imagery of anyone else's, so a
// shared link carries no licence of its own. Rendered by Chromium; run again after a change to the identity.
//
// Usage (from web/): node scripts/brand-images.mjs

import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const font = (pkg, file) => readFileSync(join(WEB, "node_modules", "@fontsource-variable", pkg, "files", file)).toString("base64");
const MONO = font("martian-mono", "martian-mono-latin-wdth-normal.woff2");
const SANS = font("atkinson-hyperlegible-next", "atkinson-hyperlegible-next-latin-wght-normal.woff2");

const T = { space: "#05070a", board: "#0d0e10", board2: "#121417", tile: "#1c1f23", seam: "#060708", rule: "#2a2e33",
  flap: "#f3f0e7", flapDim: "#b9b5aa", flapFaint: "#8f8b82", sign: "#ffc72c", ink: "#0d0e10", cancel: "#ff6a3d" };

const LOGO = (size) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="2" fill="${T.sign}"/><path d="M12 4.5L19.5 12 12 19.5 4.5 12z" fill="${T.ink}"/></svg>`;

/** A word as split-flap tiles, one character each, with the hinge seam across the middle. */
const flaps = (text, colour = T.flap) => [...text].map((ch) => `<span class="flap" style="color:${colour}">${ch === " " ? "&nbsp;" : ch}</span>`).join("");

const ROWS = [
  ["SENTINEL-2C", "41.83N 12.67E", "SCHEDULED", T.flap],
  ["SENTINEL-1D", "41.83N 12.67E", "NO PASS", T.flapDim],
  ["LANDSAT 9", "41.83N 12.67E", "CANCELLED", T.cancel],
];

const page = (body, w, h) => `<!doctype html><html><head><style>
@font-face { font-family: "Mono"; src: url(data:font/woff2;base64,${MONO}) format("woff2"); font-weight: 100 900; font-stretch: 50% 100%; }
@font-face { font-family: "Sans"; src: url(data:font/woff2;base64,${SANS}) format("woff2"); font-weight: 200 800; }
* { box-sizing: border-box; margin: 0; }
html, body { width: ${w}px; height: ${h}px; overflow: hidden; background: ${T.board}; }
.card { position: relative; width: ${w}px; height: ${h}px; padding: 56px 64px; display: flex; flex-direction: column; gap: 34px;
  background: radial-gradient(120% 90% at 85% -10%, #1a1d22 0%, ${T.board} 55%), ${T.board}; font-family: "Sans", sans-serif; color: ${T.flap}; }
.brand { display: flex; align-items: center; gap: 18px; font-weight: 800; font-size: 30px; letter-spacing: 0.16em; }
.brand small { font-weight: 400; letter-spacing: 0.01em; font-size: 22px; color: ${T.flapDim}; margin-left: 10px; }
.sign { align-self: flex-start; background: ${T.sign}; color: ${T.ink}; font-weight: 800; font-size: 54px; line-height: 1.08;
  padding: 22px 30px 24px; border-radius: 4px; max-width: 900px; letter-spacing: -0.005em; box-shadow: 0 2px 0 #b38a12; }
.board { margin-top: auto; display: flex; flex-direction: column; gap: 10px; padding: 18px 20px; background: ${T.board2};
  border: 1px solid ${T.rule}; border-radius: 6px; }
.row { display: flex; align-items: center; gap: 22px; }
.who { width: 300px; font-weight: 800; font-size: 24px; color: ${T.sign}; }
.where { flex: 1; font-family: "Mono"; font-stretch: 78%; font-size: 20px; color: ${T.flapFaint}; letter-spacing: 0.04em; }
.flaps { display: flex; gap: 4px; }
.flap { position: relative; width: 30px; height: 42px; display: grid; place-items: center; background: ${T.tile}; border-radius: 3px;
  font-family: "Mono"; font-stretch: 78%; font-weight: 600; font-size: 26px; }
.flap::after { content: ""; position: absolute; left: 0; right: 0; top: 50%; height: 2px; margin-top: -1px; background: ${T.seam}; }
</style></head><body>${body}</body></html>`;

const og = page(`<div class="card">
  <div class="brand">${LOGO(48)}<span>TERRA INCERTA</span><small>an observatory that says how sure it is</small></div>
  <div class="sign">When will a satellite photograph this place, and how sure is the answer?</div>
  <div class="board">${ROWS.map(([who, where, what, colour]) => `<div class="row"><span class="who">${who}</span><span class="where">${where}</span><span class="flaps">${flaps(what.padEnd(9), colour)}</span></div>`).join("")}</div>
</div>`, 1200, 630);

const icon = page(`<div style="width:180px;height:180px;display:grid;place-items:center;background:${T.sign}">
  <svg width="124" height="124" viewBox="0 0 24 24"><path d="M12 2.5L21.5 12 12 21.5 2.5 12z" fill="${T.ink}"/></svg></div>`, 180, 180);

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
