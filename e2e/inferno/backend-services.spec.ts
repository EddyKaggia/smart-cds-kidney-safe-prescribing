import { expect, test } from "@playwright/test";
import { CLIENT_TYPES, ClientSuiteRun, describe, mensahData, requestsOf } from "./inferno";

/**
 * Inferno's SMART App Launch STU2.2 Client suite, Backend Services client type, against the
 * population service. Inferno is the EHR: it checks the registration (the service's JWKS URL),
 * waits while the service signs in with a signed assertion and reads data, then verifies the
 * token request and how the token was used.
 */
const POPULATION = process.env.POPULATION_URL ?? "http://localhost:8096";

test("the population service is a conformant SMART Backend Services client", async ({ request }) => {
  const { readBundle, searchBundle } = mensahData();
  const run = await ClientSuiteRun.start(CLIENT_TYPES.backendServices, [
    { name: "client_id", value: "kidney-population" },
    // Registered as a JWKS URL, as the service is with an EHR (ADR-011).
    { name: "smart_jwk_set", value: "http://gateway:8092/.well-known/jwks.json" },
    { name: "fhir_read_resources_bundle", value: readBundle },
    { name: "echoed_fhir_response", value: searchBundle },
  ]);
  const { continuation_url } = await run.waitingForClient();

  // The client under test does its work while Inferno waits.
  await request.post(`${POPULATION}/api/review-list/run`);
  let job: { status: { state: string; lastRun?: string; lastError?: string }; list: { rows: { patientId: string; severity: string }[] } | null };
  await expect.poll(async () => {
    job = await (await request.get(`${POPULATION}/api/review-list`)).json();
    return job.status.state === "idle" && Boolean(job.status.lastRun);
  }, { timeout: 60_000 }).toBe(true);
  expect(job!.status.lastError).toBeUndefined();
  expect(job!.list!.rows.map((r) => [r.patientId, r.severity])).toEqual([["kidney-mensah", "critical"]]);

  const results = await run.finish(continuation_url!);
  console.log(describe(results));
  // Every test must pass: a skip ("No SMART token requests made") means the client did not do
  // what the test needed.
  expect(results.map((r) => [r.test_id!.split("-").pop(), r.result])).toEqual([
    ["smart_client_registration_bsca_verification", "pass"],
    ["smart_client_access_bsca_interaction", "pass"],
    ["smart_client_token_request_bsca_verification", "pass"],
    ["smart_client_token_use_verification", "pass"],
  ]);
  // Parallel searches share one token.
  expect(requestsOf(results, "token_request_bsca_verification")).toHaveLength(1);
});
