import { describe, expect, it } from "vitest";
import type { BackendServicesClient } from "./backend-auth";
import { FhirReader, within } from "./fhir";

const BASE = "https://ehr.test/fhir";

function reader(responses: Record<string, () => Response>) {
  const asked: { url: string; auth: string | null }[] = [];
  let tokens = 0;
  const auth = { accessToken: async () => `t${tokens || ++tokens}`, invalidate: () => void ++tokens } as unknown as BackendServicesClient;
  const fetchFn = (async (input: string | URL, init?: RequestInit) => {
    asked.push({ url: String(input), auth: new Headers(init?.headers).get("authorization") });
    return (responses[String(input)] ?? (() => new Response("{}", { status: 404 })))();
  }) as typeof fetch;
  return { fhir: new FhirReader({ baseUrl: BASE, auth, fetch: fetchFn, timeoutMs: 1000 }), asked };
}

const bundle = (ids: string[], next?: string) => () => Response.json({ resourceType: "Bundle", entry: ids.map((id) => ({ resource: { resourceType: "Patient", id } })), ...(next ? { link: [{ relation: "next", url: next }] } : {}) });

describe("reading from the FHIR server", () => {
  it("never sends the token to a paging link on another server", async () => {
    const { fhir, asked } = reader({ [`${BASE}/Patient`]: bundle(["a"], "https://ehr.test.attacker.example/fhir?page=2") });
    expect((await fhir.resources("Patient")).map((r) => r.id)).toEqual(["a"]);
    expect(asked).toHaveLength(1);
  });

  it("follows paging on the same server", async () => {
    const { fhir } = reader({ [`${BASE}/Patient`]: bundle(["a"], `${BASE}?page=2`), [`${BASE}?page=2`]: bundle(["b"]) });
    expect((await fhir.resources("Patient")).map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("gets a new token once when the server says 401, then gives up", async () => {
    let calls = 0;
    const { fhir, asked } = reader({ [`${BASE}/Patient/a`]: () => (++calls === 1 ? new Response("", { status: 401 }) : Response.json({ resourceType: "Patient", id: "a" })) });
    expect((await fhir.resources("Patient/a"))[0]!.id).toBe("a");
    expect(asked.map((a) => a.auth)).toEqual(["Bearer t1", "Bearer t2"]);

    const always401 = reader({ [`${BASE}/Patient/b`]: () => new Response("", { status: 401 }) });
    await expect(always401.fhir.resources("Patient/b")).rejects.toThrow("401");
    expect(always401.asked).toHaveLength(2);
  });

  it("knows what is on the server", () => {
    expect(within(`${BASE}/Patient`, BASE)).toBe(true);
    expect(within(`${BASE}?page=2`, BASE)).toBe(true);
    expect(within("https://ehr.test/fhirx/Patient", BASE)).toBe(false);
  });
});
