import { defineConfig, devices } from "@playwright/test";

// End-to-end tests run against the static production build.
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:4321" },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: "npx serve out -l 4321", port: 4321, reuseExistingServer: true },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
});
