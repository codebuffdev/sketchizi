import { defineConfig, devices } from "@playwright/test";

// The whole browser suite against the production build, as GitHub runs it. Build first, then:
//   npx --prefix e2e playwright test -c e2e/playwright.ci.config.js
export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.js",
  fullyParallel: true,
  forbidOnly: true,
  timeout: 45_000,
  retries: 1, // a test that needed its second try is listed as "flaky"
  workers: 3,
  reporter: process.env.GITHUB_ACTIONS ? [["list"], ["github"]] : [["line"]],
  use: { baseURL: "http://127.0.0.1:4173", trace: "on-first-retry" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: "npm run preview --prefix .. -- --port 4173 --strictPort --host 127.0.0.1",
    url: "http://127.0.0.1:4173",
    timeout: 60_000,
  },
});
