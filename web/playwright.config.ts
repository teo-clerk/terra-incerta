import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Locally, use the system Chromium when Playwright's own build is not downloaded; CI installs its own.
const SYSTEM_CHROMIUM = "/usr/bin/chromium";
const executablePath = !process.env.CI && existsSync(SYSTEM_CHROMIUM) ? SYSTEM_CHROMIUM : undefined;

// The built site, served as it will be hosted. WebGL runs on SwiftShader in headless Chromium.
export default defineConfig({
  testDir: "e2e",
  // A hosted runner draws the globe several times slower than a computer with a graphics card.
  timeout: process.env.CI ? 300_000 : 90_000,
  expect: { timeout: process.env.CI ? 60_000 : 20_000 },
  fullyParallel: false,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:4173",
    trace: "retain-on-failure",
    launchOptions: { executablePath, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: "npx vite preview --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
