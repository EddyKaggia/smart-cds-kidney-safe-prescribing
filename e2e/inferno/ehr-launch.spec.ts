import { expect, test } from "@playwright/test";
import { CLIENT_TYPES, ClientSuiteRun, describe, mensahData } from "./inferno";

/**
 * Inferno's SMART App Launch STU2.2 Client suite, public client type, against the Kidney
 * Dashboard. Inferno is the EHR: it gives a launch link (iss and launch), authorises the app,
 * issues a token for the PKCE code exchange, and serves the FHIR data. It then verifies the
 * authorisation request, the token request and how the token was used.
 */
const APP = process.env.INFERNO_APP_URL ?? "https://localhost:5443";

test("the Kidney Dashboard is a conformant SMART public client (EHR launch with PKCE)", async ({ page }) => {
  const { readBundle, searchBundle } = mensahData();
  const run = await ClientSuiteRun.start(CLIENT_TYPES.publicAppLaunch, [
    { name: "client_id", value: "kidney-dashboard" },
    { name: "smart_launch_urls", value: `${APP}/launch.html` },
    { name: "smart_redirect_uris", value: `${APP}/index.html` },
    { name: "launch_context", value: JSON.stringify({ patient: "kidney-mensah" }) },
    { name: "fhir_user_relative_reference", value: "Practitioner/kidney-dr-brooks" },
    { name: "fhir_read_resources_bundle", value: readBundle },
    { name: "echoed_fhir_response", value: searchBundle },
  ]);
  const { launch_urls, continuation_url } = await run.waitingForClient();

  // The EHR launch: open the app's launch URL with Inferno's iss and launch handle, as an EHR would.
  await page.goto(launch_urls!.split(",")[0]!);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Mensah", { timeout: 30_000 });
  await expect(page.getByText("G4 A2").first()).toBeVisible();
  await expect(page.getByText("Contraindicated").first()).toBeVisible();

  const results = await run.finish(continuation_url!);
  console.log(describe(results));
  expect(results.map((r) => [r.test_id!.split("-").pop(), r.result])).toEqual([
    ["smart_client_registration_alp_verification", "pass"],
    ["smart_client_access_alp_interaction", "pass"],
    ["smart_client_authorization_request_alp_verification", "pass"],
    ["smart_client_token_request_alp_verification", "pass"],
    ["smart_client_token_use_verification", "pass"],
  ]);
});
