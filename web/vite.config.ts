import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { arcgisKey } from "./src/layers/arcgis";
import { siteInfo } from "./src/publish/siteInfo";

const ARCGIS_KEY = arcgisKey(process.env);
/** The close-up detail (src/globe/detail.ts), asked only when the camera comes close: Esri's address for a site built
 * with an ArcGIS key, or the one it answers without; only the one in use is let in, scoped to the imagery's path. */
const ESRI_IMAGERY = ARCGIS_KEY ? "https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/"
  : "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/";
const TILE_HOSTS = ["https://tiles.maps.eox.at", "https://wmts.terrascope.be", "https://tile.openstreetmap.org", "https://gibs.earthdata.nasa.gov",
  ESRI_IMAGERY];
/** Live Sentinel-2 pictures (src/sentinel2/), read only after the visitor asks: Earth Search's catalogue, and byte
 * ranges of the scenes' files, scoped to the collection's path in Element 84's bucket. */
const SENTINEL2_HOSTS = ["https://earth-search.aws.element84.com", "https://e84-earth-search-sentinel-data.s3.us-west-2.amazonaws.com/sentinel-2-c1-l2a/"];
/** Terrain Tiles for the 3D relief and clicked heights (src/globe/terrain.ts), read with fetch. Scoped to the
 * bucket's path: the bare host would let a script send data to any S3 bucket. */
const TERRAIN_HOST = "https://s3.amazonaws.com/elevation-tiles-prod/";
/** Meteosat's clouds from EUMETSAT's view service, asked only after the visitor turns a Meteosat row on
 * (configs/layers.yaml ask_first, src/layers/ask.ts): tile pictures, and fetch for the value under the cursor.
 * Scoped to the service's path, as the terrain bucket is. */
const ASKED_HOSTS = ["https://view.eumetsat.int/geoserver/"];
/** Ships from Digitraffic's AIS service (src/ships/), read with fetch only after the visitor turns their switch on.
 * Scoped to the AIS path, as the terrain bucket is. */
const SHIP_HOSTS = ["https://meri.digitraffic.fi/api/ais/v1/"];
/** A road camera's newest picture (src/cameras/picture.ts), read with fetch only when its card opens. The pictures sit
 * at the host's root (C0150301.jpg), so the source is the host; fetch is the only way in (img-src does not name it). */
const CAMERA_HOSTS = ["https://weathercam.digitraffic.fi"];
/** Street photos (src/streetPhotos/), each asked by a press in the point card: Panoramax's search (that path only),
 * and the thumbnails and screen-sized pictures of the instances shown (instances.ts: IGN's, under /derivates/, so
 * never its full-size pictures). Both by fetch only; the pictures are shown from blob URLs. */
const STREET_PHOTO_HOSTS = ["https://api.panoramax.xyz/api/search", "https://panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net/derivates/"];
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
    `img-src 'self' data: blob: ${TILE_HOSTS.join(" ")} ${ASKED_HOSTS.join(" ")}`,
    `connect-src 'self' ${TILE_HOSTS.join(" ")} ${ASKED_HOSTS.join(" ")} ${SENTINEL2_HOSTS.join(" ")} ${TERRAIN_HOST} ${EVENT_HOSTS.join(" ")} ${SHIP_HOSTS.join(" ")} ${CAMERA_HOSTS.join(" ")} ${STREET_PHOTO_HOSTS.join(" ")} ${api}`.trim(),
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
      body{margin:0;min-height:100vh;display:grid;place-content:center;gap:24px;padding:16px;background:#000;color:#f5f5f7;font:17px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
      .brand{display:flex;align-items:center;gap:10px;font-weight:650;font-size:19px;letter-spacing:-.015em}
      p{margin:0;color:rgba(255,255,255,.68)}
      a{align-self:start;justify-self:start;background:#0071e3;color:#fff;font-weight:600;text-decoration:none;padding:11px 18px;border-radius:14px}
      a:hover{background:#0a7cf0}
      a:focus-visible{outline:2px solid #fff;outline-offset:2px;box-shadow:0 0 0 2px rgba(0,0,0,.75)}
    </style>
  </head>
  <body>
    <div class="brand"><svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.25" fill="none" stroke="#f5f5f7" stroke-width="1.5"/><path d="M12 2.75a9.25 9.25 0 0 1 0 18.5z" fill="#f5f5f7"/></svg>Terra Incerta</div>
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
  define: { CESIUM_BASE_URL: JSON.stringify("cesium/"), EOATLAS_REPO_URL: JSON.stringify(REPO_URL), EOATLAS_ARCGIS_KEY: JSON.stringify(ARCGIS_KEY) },
  build: {
    chunkSizeWarningLimit: 6000,
    sourcemap: mode !== "production",
    // Fonts are always files: a small subset inlined as a data: URI would be blocked by the page's font-src 'self'.
    assetsInlineLimit: (file: string) => (/\.(woff2?|ttf|otf)$/i.test(file) ? false : undefined),
  },
  // satellite.js ships an optional WebAssembly build whose worker uses top-level await; we use the JS build.
  worker: { format: "es" },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
}));
