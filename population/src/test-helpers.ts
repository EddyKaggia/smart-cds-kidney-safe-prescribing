import { readdirSync, readFileSync } from "node:fs";
import { decodeProtectedHeader, importJWK, jwtVerify } from "jose";
import type { Config } from "./config";
import { DEFAULT_SCOPES } from "./config";
import { generateSigningJwk, signingKeyFrom, type SigningKey } from "./keys";

export const BASE = "https://ehr.test/fhir";
export const TOKEN_URL = "https://ehr.test/oauth2/token";

export function testConfig(overrides: Partial<Config> = {}): Config {
  return {
    port: 0, host: "127.0.0.1", fhirBaseUrl: BASE, clientId: "kidney-population", scopes: DEFAULT_SCOPES,
    devGenerateKey: true, refreshMinutes: 0, runOnStart: false, fhirTimeoutMs: 2000, concurrency: 2, corsOrigins: [], ...overrides,
  };
}

export const testKey = async (): Promise<SigningKey> => signingKeyFrom(await generateSigningJwk());

/** All resources of the curated demo patients in fhir-data/. */
export function demoResources(): fhir4.Resource[] {
  const dir = new URL("../../fhir-data/patients/", import.meta.url);
  return readdirSync(dir).filter((f) => f.startsWith("kidney-")).flatMap((f) => {
    const bundle = JSON.parse(readFileSync(new URL(f, dir), "utf8")) as fhir4.Bundle;
    return (bundle.entry ?? []).map((e) => e.resource!);
  });
}

interface FakeEhrOptions {
  resources?: fhir4.Resource[];
  /** The public keys registered for the client. */
  registeredKeys: SigningKey["publicJwks"];
  clientId?: string;
  pageSize?: number;
  tokenLifetimeS?: number;
  smartConfiguration?: Record<string, unknown>;
}

/**
 * An EHR in one fetch function: SMART configuration, a token endpoint that verifies the client
 * assertion as SMART Backend Services requires, and enough FHIR search to run the job.
 */
export function fakeEhr(options: FakeEhrOptions) {
  const resources = options.resources ?? demoResources();
  const issued = new Set<string>();
  const seenJti = new Set<string>();
  const log = { tokenRequests: 0, fhirRequests: [] as string[], assertions: [] as Record<string, unknown>[], unauthorised: 0 };

  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.href === `${BASE}/.well-known/smart-configuration`) {
      return json(options.smartConfiguration ?? { token_endpoint: TOKEN_URL, grant_types_supported: ["client_credentials"], token_endpoint_auth_signing_alg_values_supported: ["RS384", "ES384"] });
    }
    if (url.href === TOKEN_URL) return token(new URLSearchParams(String(init?.body)));
    if (!url.href.startsWith(`${BASE}/`)) return json({}, 404);
    const auth = new Headers(init?.headers).get("authorization");
    if (!auth?.startsWith("Bearer ") || !issued.has(auth.slice(7))) {
      log.unauthorised++;
      return json({ resourceType: "OperationOutcome" }, 401);
    }
    log.fhirRequests.push(url.href.slice(BASE.length + 1));
    return json(search(url));
  }) as typeof fetch;

  async function token(form: URLSearchParams): Promise<Response> {
    log.tokenRequests++;
    const refuse = (description: string) => json({ error: "invalid_client", error_description: description }, 401);
    if (form.get("grant_type") !== "client_credentials") return json({ error: "unsupported_grant_type" }, 400);
    if (form.get("client_assertion_type") !== "urn:ietf:params:oauth:client-assertion-type:jwt-bearer") return refuse("bad assertion type");
    const assertion = form.get("client_assertion") ?? "";
    const header = decodeProtectedHeader(assertion);
    const jwk = options.registeredKeys.keys.find((k) => k.kid === header.kid);
    if (!jwk || header.typ !== "JWT") return refuse("unknown kid");
    try {
      const { payload } = await jwtVerify(assertion, await importJWK(jwk, header.alg), { audience: TOKEN_URL, issuer: options.clientId ?? "kidney-population", subject: options.clientId ?? "kidney-population", algorithms: ["RS384", "ES384"] });
      if (!payload.jti || seenJti.has(payload.jti)) return refuse("jti missing or replayed");
      if (!payload.exp || !payload.iat || payload.exp - payload.iat > 300) return refuse("exp more than 5 minutes after iat");
      seenJti.add(payload.jti);
      log.assertions.push(payload);
    } catch (e) {
      return refuse(String(e));
    }
    const access = `token-${issued.size + 1}`;
    issued.add(access);
    return json({ access_token: access, token_type: "bearer", expires_in: options.tokenLifetimeS ?? 300, scope: form.get("scope") });
  }

  function search(url: URL): fhir4.Resource {
    const [type, id] = url.pathname.slice(new URL(BASE).pathname.length + 1).split("/");
    if (id) return resources.find((r) => r.resourceType === type && r.id === id) ?? { resourceType: "OperationOutcome" };
    const q = url.searchParams;
    let matches = resources.filter((r) => r.resourceType === type);
    const patient = q.get("patient");
    if (patient) matches = matches.filter((r) => (r as fhir4.Observation).subject?.reference === `Patient/${patient}`);
    const codes = q.get("code")?.split(",");
    if (codes) matches = matches.filter((r) => (r as fhir4.Observation).code?.coding?.some((c) => codes.includes(`${c.system}|${c.code}`)));
    const value = q.get("value-quantity");
    if (value) {
      const limit = Number(value.slice(2));
      matches = matches.filter((r) => {
        const v = (r as fhir4.Observation).valueQuantity?.value;
        return v !== undefined && (value.startsWith("lt") ? v < limit : v > limit);
      });
    }
    const status = q.get("status");
    if (status) matches = matches.filter((r) => (r as fhir4.MedicationRequest).status === status);
    const category = q.get("category");
    if (category) matches = matches.filter((r) => (r as fhir4.Condition).category?.some((c) => c.coding?.some((x) => x.code === category)));
    const size = options.pageSize ?? 1000;
    const offset = Number(q.get("_offset") ?? 0);
    const page = matches.slice(offset, offset + size);
    const next = offset + size < matches.length ? (() => { const n = new URL(url); n.searchParams.set("_offset", String(offset + size)); return n.href; })() : undefined;
    return {
      resourceType: "Bundle", type: "searchset", total: matches.length,
      entry: page.map((resource) => ({ resource })),
      ...(next ? { link: [{ relation: "next", url: next }] } : {}),
    } as fhir4.Bundle;
  }

  return { fn, log, revoke: () => issued.clear() };
}
