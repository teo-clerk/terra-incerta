import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// The site as it is built with an ArcGIS key (VITE_ARCGIS_API_KEY), here a made-up one: a build of its own, beside the
// keyless one the other tests read. Esri is answered by the test, so no real key is needed or used.
const PORT = 4174;
const address = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  ...base,
  testDir: "e2e-key",
  // Its own folder, so a run beside the other tests does not clear theirs; under it, so CI keeps the traces of both.
  outputDir: "test-results/key",
  use: { ...base.use, baseURL: address },
  webServer: {
    command: `npm run cesium && npx vite build --outDir dist-key && npx vite preview --outDir dist-key --host 127.0.0.1 --port ${PORT} --strictPort`,
    env: { VITE_ARCGIS_API_KEY: "made-up_key.for-tests" },
    url: address,
    // Never another build that happens to be served here.
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
