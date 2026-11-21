import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { siteInfo } from "./src/publish/siteInfo";

const TILE_HOSTS = ["https://tiles.maps.eox.at", "https://wmts.terrascope.be", "https://tile.openstreetmap.org", "https://gibs.earthdata.nasa.gov"];
/** Live Sentinel-2 pictures (src/sentinel2/), read only after the visitor asks: Earth Search's catalogue, and byte
 * ranges of the scenes' files, scoped to the collection's path in Element 84's bucket. */
const SENTINEL2_HOSTS = ["https://earth-search.aws.element84.com", "https://e84-earth-search-sentinel-data.s3.us-west-2.amazonaws.com/sentinel-2-c1-l2a/"];
/** Terrain Tiles for the 3D relief and clicked heights (src/globe/terrain.ts), read with fetch. Scoped to the
 * bucket's path: the bare host would let a script send data to any S3 bucket. */
const TERRAIN_HOST = "https://s3.amazonaws.com/elevation-tiles-prod/";
/** Live events (src/events/useEvents.ts): NASA EONET and the USGS earthquake feed, read with fetch. */
const EVENT_HOSTS = ["https://eonet.gsfc.nasa.gov", "https://earthquake.usgs.gov"];

/** The production Content-Security-Policy. Only the tile hosts in configs/layers.yaml and, when set, the
 * observatory API may be contacted; no inline script, no eval. Dev mode skips it (React refresh is inline). */
function contentSecurityPolicy(apiUrl: string | undefined): Plugin {
  const api = apiUrl ? new URL(apiUrl).origin : "";
  const csp = [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${TILE_HOSTS.join(" ")}`,
    `connect-src 'self' ${TILE_HOSTS.join(" ")} ${SENTINEL2_HOSTS.join(" ")} ${TERRAIN_HOST} ${EVENT_HOSTS.join(" ")} ${api}`.trim(),
    "font-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
  ].join("; ");
  return {
    name: "eoatlas-csp",
    apply: "build",
    transformIndexHtml: (html) =>
      html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`),
  };
}

const TITLE = "Terra Incerta";
const DESCRIPTION = "An Earth observatory on a live globe that says, beside every layer, how far it may be trusted.";
const escapeAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** What a link to the site shows when shared (Open Graph, X/Twitter), the home-screen icon, and the page GitHub Pages
 * serves for a path that does not exist, with a link to the globe. Crawlers ignore a relative image, so the preview
 * image is named only when the site's address is known. The 404 page links rather than redirects: on a custom domain
 * whose address was not set, the github.io path it would send to is itself missing, and a redirect would loop. */
function publishing(site: string | null): Plugin {
  const meta = [
    ["og:type", "website"], ["og:title", TITLE], ["og:description", DESCRIPTION], ["og:site_name", TITLE],
    ...(site ? [["og:url", site], ["og:image", new URL("og.png", site).toString()], ["og:image:width", "1200"], ["og:image:height", "630"],
      ["og:image:alt", "Terra Incerta: an observatory that says how sure it is"]] : []),
  ].map(([k, v]) => `    <meta property="${k}" content="${escapeAttr(v)}" />`);
  const twitter = `    <meta name="twitter:card" content="${site ? "summary_large_image" : "summary"}" />`;
  const icon = `    <link rel="apple-touch-icon" href="apple-touch-icon.png" />`;
  const home = site ? new URL(site).pathname : "/";
  const notFound = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'" />
    <meta name="robots" content="noindex" />
    <title>Not here · ${TITLE}</title>
    <style>
      body{margin:0;min-height:100vh;display:grid;place-content:center;gap:28px;padding:16px;background:#0d0e10;color:#f3f0e7;font:17px/1.5 system-ui,sans-serif}
      .brand{display:flex;align-items:center;gap:12px;font-weight:800;letter-spacing:.16em}
      a{align-self:start;justify-self:start;background:#ffc72c;color:#0d0e10;font-weight:800;text-decoration:none;padding:10px 16px;border-radius:3px}
      a:focus-visible{outline:2px solid #f3f0e7;outline-offset:3px}
    </style>
  </head>
  <body>
    <div class="brand"><svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="2" fill="#ffc72c"/><path d="M12 4.5L19.5 12 12 19.5 4.5 12z" fill="#0d0e10"/></svg>TERRA INCERTA</div>
    <p>Nothing is at this address.</p>
    <a href="${escapeAttr(home)}">Go to the observatory</a>
  </body>
</html>
`;
  return {
    name: "eoatlas-publishing",
    apply: "build",
    transformIndexHtml: (html) => html.replace("</head>", `${[...meta, twitter, icon].join("\n")}\n  </head>`),
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "404.html", source: notFound });
    },
  };
}

const { site: SITE_URL, repo: REPO_URL } = siteInfo(process.env);

// CESIUM_BASE_URL points CesiumJS at its own static assets, copied to public/cesium by scripts/copy-cesium.mjs.
export default defineConfig(({ mode }) => ({
  base: process.env.EOATLAS_BASE ?? "./",
  plugins: [react(), contentSecurityPolicy(process.env.VITE_API_URL), publishing(SITE_URL)],
  define: { CESIUM_BASE_URL: JSON.stringify("cesium/"), EOATLAS_REPO_URL: JSON.stringify(REPO_URL) },
  build: { chunkSizeWarningLimit: 6000, sourcemap: mode !== "production" },
  // satellite.js ships an optional WebAssembly build whose worker uses top-level await; we use the JS build.
  worker: { format: "es" },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
}));
