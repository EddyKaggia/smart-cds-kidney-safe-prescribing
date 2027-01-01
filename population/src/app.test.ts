import { describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { configFromEnv } from "./config";
import { launcherRegistrationUrl } from "./launcher";
import { fakeEhr, testConfig, testKey } from "./test-helpers";

describe("the population service", () => {
  it("publishes only the public half of its key", async () => {
    const key = await testKey();
    const app = buildApp(testConfig(), { key });
    const jwks = (await app.inject("/.well-known/jwks.json")).json() as { keys: Record<string, unknown>[] };
    expect(jwks.keys).toHaveLength(1);
    expect(jwks.keys[0]).toMatchObject({ kid: key.kid, alg: "ES384", use: "sig" });
    expect(jwks.keys[0]).not.toHaveProperty("d");
  });

  it("serves the latest review list after a run", async () => {
    const key = await testKey();
    const app = buildApp(testConfig(), { key, fetch: fakeEhr({ registeredKeys: key.publicJwks }).fn, today: () => "2026-12-30" });
    expect((await app.inject("/api/review-list")).json()).toMatchObject({ list: null, status: { state: "idle" } });

    expect((await app.inject({ method: "POST", url: "/api/review-list/run" })).statusCode).toBe(202);
    await app.runNow();

    const body = (await app.inject("/api/review-list")).json() as { list: { rows: { patientId: string }[] } };
    expect(body.list.rows.map((r) => r.patientId)).toEqual(["kidney-mensah", "kidney-chen"]);
  });

  it("reports a failed run without losing the previous list", async () => {
    const key = await testKey();
    const ehr = fakeEhr({ registeredKeys: key.publicJwks });
    let broken = false;
    const fetchFn = ((input: string | URL | Request, init?: RequestInit) => (broken ? Promise.reject(new TypeError("fetch failed")) : ehr.fn(input, init))) as typeof fetch;
    const app = buildApp(testConfig(), { key, fetch: fetchFn, today: () => "2026-12-30" });
    await app.runNow();
    broken = true;
    await app.runNow();

    const body = (await app.inject("/api/review-list")).json() as { status: { lastError?: string }; list: { rows: unknown[] } };
    expect(body.status.lastError).toBeDefined();
    expect(body.list.rows).toHaveLength(2);
  });

  it("is registered with the local SMART launcher through its URL", () => {
    const url = launcherRegistrationUrl("http://launcher/", "kidney-population", "http://population:8092/.well-known/jwks.json");
    const sim = /\/v\/r4\/sim\/([^/]+)\/fhir$/.exec(url)![1]!;
    const options = JSON.parse(Buffer.from(sim, "base64url").toString()) as unknown[];
    expect(options[0]).toBe(4); // backend-service launch
    expect(options[9]).toBe("kidney-population"); // client_id
    expect(options[12]).toBe("http://population:8092/.well-known/jwks.json"); // jwks_url
    expect(options[14]).toBe(3); // backend-service client

    expect(configFromEnv({ POP_SMART_LAUNCHER_URL: "http://launcher", POP_JWKS_URL: "http://population:8092/.well-known/jwks.json" }).fhirBaseUrl).toBe(url);
  });

  it("needs a FHIR server to read", () => {
    expect(() => configFromEnv({})).toThrow("POP_FHIR_BASE_URL");
  });
});
