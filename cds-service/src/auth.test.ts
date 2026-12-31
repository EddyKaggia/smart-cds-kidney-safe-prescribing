import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "./app";
import type { Card } from "./cds-hooks";
import { draft, orderSign, sequentialIds, testConfig } from "./test-helpers";

const ISSUER = "https://ehr.test";
const SERVICE_URL = "https://cds.test/cds-services/kidney-order-sign";

let privateKey: CryptoKey;
let otherKey: CryptoKey;
let keys: (iss: string) => ReturnType<typeof createLocalJWKSet> | undefined;

beforeAll(async () => {
  const pair = await generateKeyPair("ES384");
  privateKey = pair.privateKey;
  otherKey = (await generateKeyPair("ES384")).privateKey;
  const jwks = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "ES384" }] });
  keys = (iss) => (iss === ISSUER ? jwks : undefined);
});

function token(claims: { iss?: string; aud?: string; jti?: string; iat?: number; exp?: string } = {}, key = privateKey) {
  return new SignJWT({})
    .setProtectedHeader({ alg: "ES384", kid: "k1", typ: "JWT" })
    .setIssuer(claims.iss ?? ISSUER)
    .setSubject("ehr-client")
    .setAudience(claims.aud ?? SERVICE_URL)
    .setIssuedAt(claims.iat)
    .setExpirationTime(claims.exp ?? "5m")
    .setJti(claims.jti ?? crypto.randomUUID())
    .sign(key);
}

function app() {
  return buildApp(testConfig({ allowUnauthenticated: false }), { keys, today: () => "2026-12-30", newId: sequentialIds() });
}

const payload = orderSign("mensah", draft("d1", "6809", "Metformin 500 mg tablet"));

async function call(a: ReturnType<typeof app>, authorization?: string) {
  return a.inject({ method: "POST", url: "/cds-services/kidney-order-sign", payload, headers: authorization ? { authorization } : {} });
}

describe("the EHR's JWT (CDS Hooks 2.0)", () => {
  it("is required", async () => {
    expect((await call(app())).statusCode).toBe(401);
  });

  it("accepts a fresh token from a trusted issuer, signed with its key, for this service", async () => {
    const response = await call(app(), `Bearer ${await token()}`);
    expect(response.statusCode).toBe(200);
    expect((response.json() as { cards: Card[] }).cards).toHaveLength(1);
  });

  it.each([
    ["an untrusted issuer", () => token({ iss: "https://other.test" })],
    ["another service as audience", () => token({ aud: "https://cds.test/cds-services/kidney-patient-view" })],
    ["the wrong key", () => token({}, otherKey)],
    ["an expired token", () => token({ iat: Math.floor(Date.now() / 1000) - 600, exp: "-1m" })],
    ["a token older than 5 minutes", () => token({ iat: Math.floor(Date.now() / 1000) - 600, exp: "1h" })],
  ])("refuses %s", async (_name, make) => {
    expect((await call(app(), `Bearer ${await make()}`)).statusCode).toBe(401);
  });

  it("refuses a token used twice (replay)", async () => {
    const a = app();
    const jwt = await token({ jti: "once" });
    expect((await call(a, `Bearer ${jwt}`)).statusCode).toBe(200);
    expect((await call(a, `Bearer ${jwt}`)).statusCode).toBe(401);
  });

  it("refuses something that is not a JWT", async () => {
    expect((await call(app(), "Bearer not-a-jwt")).statusCode).toBe(401);
    expect((await call(app(), "Basic dXNlcjpwYXNz")).statusCode).toBe(401);
  });
});

describe("development mode (CDS_ALLOW_UNAUTHENTICATED)", () => {
  it("answers calls with no token, or a token that does not verify", async () => {
    const dev = buildApp(testConfig({ allowUnauthenticated: true }), { keys, today: () => "2026-12-30", newId: sequentialIds() });
    expect((await call(dev)).statusCode).toBe(200);
    expect((await call(dev, `Bearer ${await token({ iss: "https://other.test" })}`)).statusCode).toBe(200);
  });
});

describe("feedback", () => {
  it("counts accepted and overridden cards per rule, with the reason code", async () => {
    const a = buildApp(testConfig(), { today: () => "2026-12-30", newId: sequentialIds() });
    const issue = async () => {
      const r = await a.inject({ method: "POST", url: "/cds-services/kidney-order-sign", payload });
      return (r.json() as { cards: Card[] }).cards[0]!;
    };
    const first = await issue();
    const second = await issue();

    const response = await a.inject({
      method: "POST",
      url: "/cds-services/kidney-order-sign/feedback",
      payload: {
        feedback: [
          { card: first.uuid, outcome: "accepted", acceptedSuggestions: [{ id: first.suggestions![0]!.uuid }], outcomeTimestamp: "2026-12-30T10:00:00Z" },
          { card: second.uuid, outcome: "overridden", overrideReason: { reason: { system: "x", code: "specialist-advice" }, userComment: "renal team agreed" }, outcomeTimestamp: "2026-12-30T10:05:00Z" },
          { card: "unknown-card", outcome: "accepted", outcomeTimestamp: "2026-12-30T10:06:00Z" },
        ],
      },
    });
    expect(response.statusCode).toBe(200);

    const summary = (await a.inject({ method: "GET", url: "/feedback-summary" })).json() as { rules: Record<string, unknown> };
    expect(summary.rules["metformin-egfr"]).toEqual({ issued: 2, accepted: 1, overridden: 1, overrideReasons: { "specialist-advice": 1 } });
    expect(JSON.stringify(summary)).not.toContain("renal team agreed");
  });
});
