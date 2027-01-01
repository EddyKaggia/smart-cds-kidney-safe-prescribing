import { defineConfig, devices } from "@playwright/test";

/**
 * Tests against Docker services that must already be running:
 * - stack: the local stack from the root docker-compose.yml (app on 5173, launcher on 9090, ...).
 *   End-to-end flows and the accessibility audit. Started by e2e/stack/run.sh.
 */
export default defineConfig({
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 1,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { ...devices["Desktop Chrome"], trace: "retain-on-failure" },
  projects: [
    { name: "stack", testDir: "stack", timeout: 60_000, use: { baseURL: process.env.APP_URL ?? "http://localhost:5173" } },
  ],
});
