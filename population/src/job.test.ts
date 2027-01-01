import { describe, expect, it } from "vitest";
import { BackendServicesClient } from "./backend-auth";
import { DEFAULT_SCOPES } from "./config";
import { FhirReader } from "./fhir";
import { patientIds, runReviewList } from "./job";
import { BASE, demoResources, fakeEhr, testKey } from "./test-helpers";

async function run(options: { pageSize?: number; resources?: fhir4.Resource[] } = {}) {
  const key = await testKey();
  const ehr = fakeEhr({ registeredKeys: key.publicJwks, ...options });
  const auth = new BackendServicesClient({ fhirBaseUrl: BASE, clientId: "kidney-population", scopes: DEFAULT_SCOPES, key, fetch: ehr.fn, timeoutMs: 1000 });
  const fhir = new FhirReader({ baseUrl: BASE, auth, fetch: ehr.fn, timeoutMs: 1000 });
  const list = await runReviewList({ fhir, fhirBaseUrl: BASE, concurrency: 2, today: "2026-12-30" });
  return { list, ehr };
}

describe("the review list over the demo patients", () => {
  it("lists Mr. Mensah (contraindicated) then Mrs. Chen (review)", async () => {
    const { list } = await run();

    expect(list.rows.map((r) => [r.name, r.stage, r.severity, r.latestEgfr.value])).toEqual([
      ["Daniel Kofi Mensah", "G4 A2", "critical", 24],
      ["Mei Chen", "G3b A2", "warning", 37],
    ]);
    expect(list.rows[0]).toMatchObject({ patientId: "kidney-mensah", mrn: "KD100001", problemListGap: true, status: "ckd" });
    expect(list.rows[0]!.medications.map((m) => [m.name, m.severity])).toEqual([
      ["Metformin 1000 mg tablet", "critical"],
      ["Ibuprofen 400 mg tablet", "warning"],
    ]);
    expect(list.rows[1]!.medications).toEqual([{ name: "Metformin 500 mg tablet", severity: "warning", summary: "Review: eGFR 37 (30 to 44)" }]);
  });

  it("checks every candidate the searches find, and leaves out those the rules clear", async () => {
    const { list } = await run();
    // Owusu (an acute eGFR of 28, recovered), Silva (creatinine only, eGFR 46) and Keane
    // (G3b, nothing flagged) are candidates but not listed. Rahman is never a candidate.
    expect(list.candidates).toBe(5);
    expect(list.failed).toBe(0);
    expect(list.rulesVersion).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("follows paging", async () => {
    const { list, ehr } = await run({ pageSize: 3 });
    expect(list.rows.map((r) => r.patientId)).toEqual(["kidney-mensah", "kidney-chen"]);
    expect(ehr.log.fhirRequests.some((r) => r.includes("_offset=3"))).toBe(true);
  });

  it("counts a patient whose data cannot be read, without naming them, and lists the rest", async () => {
    const resources = demoResources().filter((r) => !(r.resourceType === "Patient" && r.id === "kidney-chen"));
    const { list } = await run({ resources });
    expect(list.failed).toBe(1);
    expect(list.rows.map((r) => r.patientId)).toEqual(["kidney-mensah"]);
  });
});

describe("patient IDs from search results", () => {
  const obs = (reference: string) => ({ resourceType: "Observation", subject: { reference } }) as fhir4.Observation;

  it("accepts relative references and absolute ones on this server, once each", () => {
    expect(patientIds([obs("Patient/a"), obs("Patient/a"), obs(`${BASE}/Patient/b`)], BASE)).toEqual(["a", "b"]);
  });

  it("ignores references to other servers, other types and odd IDs", () => {
    expect(patientIds([obs("https://elsewhere.test/fhir/Patient/x"), obs("Group/g"), obs("Patient/../../x"), obs("Patient/a?b=1")], BASE)).toEqual([]);
  });
});
