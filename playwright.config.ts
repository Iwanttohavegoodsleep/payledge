import { defineConfig, devices } from "@playwright/test";

// `next build` and `next start` don't read this file on their own.
process.loadEnvFile(".env.development.local");
// The browser tests never call the real Gemini, also when the shell has a key.
process.env.GEMINI_STAND_IN = "good";
// Running them often must not use up the limit of the day.
process.env.AI_READS_PER_DAY = "1000000";
process.env.CRON_SECRET = "browser-tests";

const baseURL = "http://localhost:3100";

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  workers: 2,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: "npm run build && npm run start -- -p 3100",
    // Not `url`: that waits for a working home page, so a broken one would never reach the tests.
    port: 3100,
    reuseExistingServer: false,
    stdout: "pipe",
    timeout: 240_000,
  },
});
