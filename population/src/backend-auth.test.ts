import { describe, expect, it } from "vitest";
import { AuthError, BackendServicesClient } from "./backend-auth";
import { BASE, fakeEhr, testKey, TOKEN_URL } from "./test-helpers";
import { DEFAULT_SCOPES } from "./config";

async function setup(overrides: { registered?: "other-key"; lifetime?: number; smartConfiguration?: Record<string, unknown> } = {}) {
  const key = await testKey();
  const registered = overrides.registered ? (await testKey()).publicJwks : key.publicJwks;
  const ehr = fakeEhr({ resources: [], registeredKeys: registered, ...(overrides.lifetime ? { tokenLifetimeS: overrides.lifetime } : {}), ...(overrides.smartConfiguration ? { smartConfiguration: overrides.smartConfiguration } : {}) });
  let now = Date.now();
  const client = new BackendServicesClient({ fhirBaseUrl: BASE, clientId: "kidney-population", scopes: DEFAULT_SCOPES, key, fetch: ehr.fn, timeoutMs: 1000, now: () => now });
  return { client, ehr, key, advance: (ms: number) => (now += ms) };
}

describe("SMART Backend Services sign-in", () => {
  it("gets a token with a client assertion the server can verify", async () => {
    const { client, ehr } = await setup();

    expect(await client.accessToken()).toBe("token-1");
    const [assertion] = ehr.log.assertions;
    expect(assertion).toMatchObject({ iss: "kidney-population", sub: "kidney-population", aud: TOKEN_URL });
    expect(assertion!.exp as number).toBeLessThanOrEqual(Math.floor(Date.now() / 1000) + 300);
    expect(client.grantedScopes).toBe("system/Patient.rs system/Observation.rs system/Condition.rs system/MedicationRequest.rs");
  });

  it("asks for read-only system scopes for the four resource types", async () => {
    expect(DEFAULT_SCOPES.split(" ")).toEqual(["system/Patient.rs", "system/Observation.rs", "system/Condition.rs", "system/MedicationRequest.rs"]);
    expect(DEFAULT_SCOPES).not.toMatch(/\*|\.c|\.u|\.d|write/);
  });

  it("reuses the token until a minute before it expires, then gets a new one with a new jti", async () => {
    const { client, ehr, advance } = await setup({ lifetime: 300 });
    await client.accessToken();
    advance(230_000);
    expect(await client.accessToken()).toBe("token-1");
    advance(20_000);
    expect(await client.accessToken()).toBe("token-2");
    expect(ehr.log.tokenRequests).toBe(2);
    expect(ehr.log.assertions[0]!.jti).not.toBe(ehr.log.assertions[1]!.jti);
  });

  it("makes one token request for requests that need a token at the same time", async () => {
    const { client, ehr } = await setup();
    const tokens = await Promise.all([client.accessToken(), client.accessToken(), client.accessToken()]);
    expect(tokens).toEqual(["token-1", "token-1", "token-1"]);
    expect(ehr.log.tokenRequests).toBe(1);
  });

  it("tries again after a failed token request", async () => {
    const { client, ehr } = await setup({ registered: "other-key" });
    await expect(client.accessToken()).rejects.toThrow(AuthError);
    await expect(client.accessToken()).rejects.toThrow(AuthError);
    expect(ehr.log.tokenRequests).toBe(2);
  });

  it("reports the server's reason when the key is not the registered one", async () => {
    const { client } = await setup({ registered: "other-key" });
    await expect(client.accessToken()).rejects.toThrow(new AuthError("Token request refused (HTTP 401): invalid_client: unknown kid"));
  });

  it("refuses a server that does not offer client_credentials", async () => {
    const { client } = await setup({ smartConfiguration: { token_endpoint: TOKEN_URL, grant_types_supported: ["authorization_code"] } });
    await expect(client.accessToken()).rejects.toThrow("does not offer client_credentials");
  });
});
