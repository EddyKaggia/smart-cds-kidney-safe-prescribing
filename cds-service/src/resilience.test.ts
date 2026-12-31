import { describe, expect, it } from "vitest";
import { buildApp } from "./app";
import type { Card } from "./cds-hooks";
import { demoPrefetch, draft, orderSign, sequentialIds, testConfig } from "./test-helpers";

/** A fetch that answers from a map of URL → FHIR resource, and records what it was asked. */
function fakeFhir(responses: Record<string, unknown>) {
  const asked: { url: string; authorization: string | undefined }[] = [];
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    asked.push({ url, authorization: new Headers(init?.headers).get("authorization") ?? undefined });
    const body = responses[url];
    return body === undefined ? new Response("{}", { status: 404 }) : Response.json(body);
  }) as typeof fetch;
  return { fn, asked };
}

const cardsOf = (r: { json(): unknown }) => (r.json() as { cards: Card[] }).cards;

describe("data the EHR did not prefetch", () => {
  const server = "https://ehr.test/fhir";

  function withoutPrefetch() {
    const request = orderSign("mensah", draft("d1", "6809", "Metformin 500 mg tablet"));
    const { prefetch } = demoPrefetch("mensah");
    delete request.prefetch;
    request.fhirServer = server;
    request.fhirAuthorization = { access_token: "token-123", token_type: "Bearer" };
    return { request, prefetch };
  }

  it("is fetched from the EHR's FHIR server when that server is allowed, with the EHR's token, following pages", async () => {
    const { request, prefetch } = withoutPrefetch();
    const labs = prefetch.labs as fhir4.Bundle;
    const half = Math.ceil(labs.entry!.length / 2);
    const id = "kidney-mensah";
    const fhir = fakeFhir({
      [`${server}/Patient/${id}`]: prefetch.patient,
      [`${server}/Observation?patient=${id}&code=${encodeURIComponent("http://loinc.org|98979-8,http://loinc.org|62238-1,http://loinc.org|33914-3,http://loinc.org|2160-0,http://loinc.org|14682-9,http://loinc.org|9318-7,http://loinc.org|2823-3,http://loinc.org|29463-7")}&_sort=-date&_count=100`]:
        { ...labs, entry: labs.entry!.slice(0, half), link: [{ relation: "next", url: `${server}?page=2` }] },
      [`${server}?page=2`]: { ...labs, entry: labs.entry!.slice(half) },
      [`${server}/Condition?patient=${id}&category=problem-list-item&_count=100`]: prefetch.conditions,
      [`${server}/MedicationRequest?patient=${id}&status=active&_count=100`]: prefetch.medications,
    });
    const app = buildApp(testConfig({ allowedFhirServers: [server] }), { fetch: fhir.fn, today: () => "2026-12-30", newId: sequentialIds() });

    const response = await app.inject({ method: "POST", url: "/cds-services/kidney-order-sign", payload: request });

    expect(cardsOf(response).map((c) => c.indicator)).toEqual(["critical"]);
    expect(fhir.asked).toHaveLength(5);
    expect(fhir.asked.every((a) => a.authorization === "Bearer token-123")).toBe(true);
  });

  it("is not fetched from a server that is not allowed: no cards, and no request sent", async () => {
    const { request } = withoutPrefetch();
    request.fhirServer = "https://ehr.test.attacker.example/fhir";
    const fhir = fakeFhir({});
    const app = buildApp(testConfig({ allowedFhirServers: [server] }), { fetch: fhir.fn });

    const response = await app.inject({ method: "POST", url: "/cds-services/kidney-order-sign", payload: request });

    expect(response.statusCode).toBe(200);
    expect(cardsOf(response)).toEqual([]);
    expect(fhir.asked).toEqual([]);
  });
});

describe("failing open", () => {
  it("answers with no cards when the FHIR server errors", async () => {
    const request = orderSign("mensah", draft("d1", "6809", "Metformin"));
    delete request.prefetch;
    request.fhirServer = "https://ehr.test/fhir";
    const app = buildApp(testConfig({ allowedFhirServers: ["https://ehr.test/fhir"] }), { fetch: fakeFhir({}).fn });

    const response = await app.inject({ method: "POST", url: "/cds-services/kidney-order-sign", payload: request });

    expect(response.statusCode).toBe(200);
    expect(cardsOf(response)).toEqual([]);
  });

  it("answers with no cards when the work takes longer than the budget", async () => {
    const request = orderSign("mensah", draft("d1", "6809", "Metformin"));
    delete request.prefetch;
    request.fhirServer = "https://ehr.test/fhir";
    const never = (() => new Promise<Response>(() => {})) as typeof fetch;
    const app = buildApp(testConfig({ allowedFhirServers: ["https://ehr.test/fhir"], hookBudgetMs: 50, fhirTimeoutMs: 5000 }), { fetch: never });

    const started = Date.now();
    const response = await app.inject({ method: "POST", url: "/cds-services/kidney-order-sign", payload: request });

    expect(cardsOf(response)).toEqual([]);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe("CORS, for the CDS Hooks Sandbox in a browser", () => {
  it("allows a preflight with the Authorization header", async () => {
    const response = await buildApp(testConfig()).inject({
      method: "OPTIONS",
      url: "/cds-services/kidney-order-sign",
      headers: { origin: "https://sandbox.cds-hooks.org", "access-control-request-method": "POST", "access-control-request-headers": "authorization,content-type" },
    });

    expect(response.statusCode).toBe(204);
    expect(response.headers["access-control-allow-headers"]).toContain("Authorization");
  });
});
