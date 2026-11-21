// Copies CesiumJS's static assets (workers, widgets, bundled Natural Earth imagery) to public/cesium.
// They are served from our own origin, so the page needs no CDN and no Cesium ion token (docs/04 §6).
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const source = join(here, "..", "node_modules", "cesium", "Build", "Cesium");
const target = join(here, "..", "public", "cesium");
if (!existsSync(source)) throw new Error(`CesiumJS build not found at ${source}; run npm install`);
mkdirSync(target, { recursive: true });
for (const dir of ["Workers", "ThirdParty", "Assets"]) {
  cpSync(join(source, dir), join(target, dir), { recursive: true });
}
console.log(`cesium assets -> ${target}`);
