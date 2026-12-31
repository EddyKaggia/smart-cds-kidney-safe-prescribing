import {
  loadMedicationRequests,
  labQuery,
  medicationQuery,
  problemListQuery,
  renalLabResults,
  toLabResult,
} from "./queries";
import type { FhirSource } from "./source";

const egfr = (id: string, value: number, date: string, extra: Partial<fhir4.Observation> = {}): fhir4.Observation => ({
  resourceType: "Observation",
  id,
  status: "final",
  code: { coding: [{ system: "http://loinc.org", code: "98979-8" }] },
  effectiveDateTime: date,
  valueQuantity: { value, unit: "mL/min/1.73m2", system: "http://unitsofmeasure.org", code: "mL/min/{1.73_m2}" },
  ...extra,
});

it("asks for every eGFR code, creatinine, urine ACR, potassium and weight, newest first", () => {
  const query = decodeURIComponent(labQuery("p 1"));

  expect(query).toContain("patient=p 1");
  for (const code of ["98979-8", "62238-1", "33914-3", "2160-0", "14682-9", "9318-7", "2823-3", "29463-7"]) {
    expect(query).toContain(`http://loinc.org|${code}`);
  }
  expect(query).toContain("_sort=-date");
});

it("uses the US Core search parameters for the problem list and prescriptions", () => {
  expect(problemListQuery("p1")).toBe("Condition?patient=p1&category=problem-list-item&_count=100");
  expect(medicationQuery("p1")).toBe("MedicationRequest?patient=p1&status=active&_count=100");
});

it("reads value, unit, date and which test it is", () => {
  expect(toLabResult(egfr("o1", 24, "2026-12-01T09:00:00Z"))).toMatchObject({
    id: "o1",
    lab: { label: "eGFR (CKD-EPI 2021)", kind: "egfr" },
    value: 24,
    unit: "mL/min/1.73m2",
    date: "2026-12-01T09:00:00Z",
  });
});

it("keeps a text result such as <15", () => {
  const result = toLabResult(egfr("o1", 0, "2026-12-01", { valueQuantity: undefined, valueString: "<15" }));
  expect(result).toMatchObject({ value: undefined, text: "<15" });
});

it("ignores codes it does not know", () => {
  expect(toLabResult(egfr("o1", 5, "2026-12-01", { code: { coding: [{ system: "http://loinc.org", code: "718-7" }] } })))
    .toBeUndefined();
});

it("leaves weight and results entered in error out of the table, and sorts by time, whatever the offset", () => {
  const results = renalLabResults([
    egfr("older", 41, "2026-02-10T08:00:00+00:00"),
    egfr("error", 99, "2026-12-15T08:00:00Z", { status: "entered-in-error" }),
    egfr("weight", 82, "2026-12-15T08:00:00Z", { code: { coding: [{ system: "http://loinc.org", code: "29463-7" }] } }),
    // Later instant, although its text sorts earlier.
    egfr("newer", 35, "2026-02-10T04:00:00-05:00"),
  ]);

  expect(results.map((r) => r.id)).toEqual(["newer", "older"]);
});

it("keeps only resources of the type asked for (a search can include OperationOutcome)", async () => {
  const source: FhirSource = {
    serverUrl: "http://fhir.test",
    patientId: "p1",
    read: async () => { throw new Error("not used"); },
    search: async <T extends fhir4.Resource>() => [
      { resourceType: "MedicationRequest", id: "m1", status: "active", intent: "order", subject: {} },
      { resourceType: "OperationOutcome", issue: [] },
    ] as unknown as T[],
  };

  expect((await loadMedicationRequests(source)).map((m) => m.id)).toEqual(["m1"]);
});
