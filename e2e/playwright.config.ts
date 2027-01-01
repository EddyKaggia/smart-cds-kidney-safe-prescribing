import { defineConfig, devices } from "@playwright/test";

/**
 * Two sets of tests, each against Docker services that must already be running:
 * - stack: the local stack from the root docker-compose.yml (app on 5173, launcher on 9090, ...).
 *   End-to-end flows and the accessibility audit.
 * - inferno: conformance/inferno/docker-compose.yml, with Inferno playing the EHR for the app
 *   and the population service. Started by conformance/inferno/run.sh.
 */
export default defineConfig({
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 1,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { ...devices["Desktop Chrome"], trace: "retain-on-failure" },
  projects: [
    { name: "stack", testDir: "stack", timeout: 60_000, use: { baseURL: process.env.APP_URL ?? "http://localhost:5173" } },
    // The app under test is served with a throwaway self-signed certificate (conformance/inferno/run.sh).
    { name: "inferno", testDir: "inferno", timeout: 180_000, use: { ignoreHTTPSErrors: true } },
  ],
});
