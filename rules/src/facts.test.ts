import { describe, expect, it } from "vitest";
import { ICD10CM, LOINC, RXNORM, SNOMED } from "./codes";
import { factsFromFhir } from "./facts";

const patient: fhir4.Patient = { resourceType: "Patient", id: "p", gender: "female", birthDate: "1960-01-01" };

function observation(id: string, code: string, value: number, unit: string, extra: Partial<fhir4.Observation> = {}): fhir4.Observation {
  return {
    resourceType: "Observation",
    id,
    status: "final",
    code: { coding: [{ system: LOINC, code }] },
    effectiveDateTime: "2026-06-01",
    valueQuantity: { value, unit, code: unit },
    ...extra,
  };
}

function condition(id: string, coding: fhir4.Coding, extra: Partial<fhir4.Condition> = {}): fhir4.Condition {
  return {
    resourceType: "Condition",
    id,
    subject: { reference: "Patient/p" },
    clinicalStatus: { coding: [{ code: "active" }] },
    category: [{ coding: [{ code: "problem-list-item" }] }],
    code: { coding: [coding] },
    ...extra,
  };
}

function prescription(id: string, rxnorm: string, extra: Partial<fhir4.MedicationRequest> = {}): fhir4.MedicationRequest {
  return {
    resourceType: "MedicationRequest",
    id,
    status: "active",
    intent: "order",
    subject: { reference: "Patient/p" },
    medicationCodeableConcept: { coding: [{ system: RXNORM, code: rxnorm, display: id }], text: `${id} tablet` },
    dosageInstruction: [{ text: "once daily" }],
    ...extra,
  };
}

const empty = { patient, observations: [], conditions: [], medicationRequests: [] };

describe("factsFromFhir: results", () => {
  it("files each result under its kind, in the rules' units, oldest first", () => {
    const f = factsFromFhir({
      ...empty,
      observations: [
        observation("cr2", "14682-9", 130, "umol/L", { effectiveDateTime: "2026-07-01" }),
        observation("cr1", "2160-0", 1.2, "mg/dL"),
        observation("acr", "9318-7", 3.4, "mg/mmol"),
        observation("wt", "29463-7", 154, "[lb_av]"),
      ],
    });
    expect(f.creatinine.map((c) => [c.observationId, Number(c.value.toFixed(2))])).toEqual([["cr1", 1.2], ["cr2", 1.47]]);
    expect(f.uacr[0]!.value).toBeCloseTo(30.1, 1);
    expect(f.weight[0]!.value).toBeCloseTo(69.9, 1);
    expect(f.patient).toEqual({ sex: "female", birthDate: "1960-01-01" });
  });

  it("leaves out results that are not final, have a comparator, or an unknown unit", () => {
    const f = factsFromFhir({
      ...empty,
      observations: [
        observation("prelim", "98979-8", 40, "mL/min/{1.73_m2}", { status: "preliminary" }),
        observation("error", "98979-8", 40, "mL/min/{1.73_m2}", { status: "entered-in-error" }),
        observation("over", "98979-8", 90, "mL/min/{1.73_m2}", { valueQuantity: { value: 90, comparator: ">" } }),
        observation("unit", "2160-0", 12, "mg/L"),
        observation("ok", "98979-8", 41, "mL/min/{1.73_m2}"),
      ],
    });
    expect(f.egfr.map((e) => e.observationId)).toEqual(["ok"]);
    expect(f.creatinine).toEqual([]);
  });

  it("has no sex for the equations when gender is other or unknown", () => {
    expect(factsFromFhir({ ...empty, patient: { ...patient, gender: "other" } }).patient.sex).toBeUndefined();
  });
});

describe("factsFromFhir: medications and conditions", () => {
  it("keeps active prescriptions, not proposals or stopped ones", () => {
    const f = factsFromFhir({
      ...empty,
      medicationRequests: [
        prescription("metformin", "6809"),
        prescription("proposed", "5640", { intent: "proposal" }),
        prescription("stopped", "7258", { status: "stopped" }),
      ],
    });
    expect(f.medications).toEqual([{ id: "metformin", name: "metformin tablet", rxnorm: ["6809"], ingredients: ["6809"], dosage: "once daily" }]);
  });

  it("recognises ingredients by name when the code is product-level, including combinations", () => {
    const f = factsFromFhir({
      ...empty,
      medicationRequests: [
        prescription("x", "198013", { medicationCodeableConcept: { coding: [{ system: RXNORM, code: "198013", display: "Naproxen 500 MG Oral Tablet" }] } }),
        prescription("y", "979468", { medicationCodeableConcept: { text: "Losartan potassium 50 MG / Hydrochlorothiazide 12.5 MG Oral Tablet" } }),
        prescription("z", "0", { medicationCodeableConcept: { text: "Metformina (not an ingredient name)" } }),
      ],
    });
    expect(f.medications.map((m) => m.ingredients)).toEqual([["7258"], ["5487", "52175"], []]);
  });

  it("reads a medication from a contained Medication, and a reference's display text", () => {
    const f = factsFromFhir({
      ...empty,
      medicationRequests: [
        prescription("contained", "0", {
          medicationCodeableConcept: undefined,
          medicationReference: { reference: "#med1" },
          contained: [{ resourceType: "Medication", id: "med1", code: { coding: [{ system: RXNORM, code: "6809", display: "metformin" }], text: "Metformin 500 mg tablet" } } as fhir4.Medication],
        }),
        prescription("referenced", "0", { medicationCodeableConcept: undefined, medicationReference: { reference: "Medication/abc", display: "ibuprofen 400 MG Oral Tablet" } }),
      ],
    });
    expect(f.medications.map((m) => [m.name, m.ingredients])).toEqual([["Metformin 500 mg tablet", ["6809"]], ["ibuprofen 400 MG Oral Tablet", ["5640"]]]);
  });

  it("recognises CKD on the problem list by SNOMED CT or ICD-10-CM N18", () => {
    const f = factsFromFhir({
      ...empty,
      conditions: [
        condition("snomed", { system: SNOMED, code: "700379002", display: "CKD stage 3b" }),
        condition("icd", { system: ICD10CM, code: "N18.4", display: "CKD stage 4" }),
        condition("dm", { system: SNOMED, code: "44054006", display: "Diabetes mellitus type 2" }),
      ],
    });
    expect(f.conditions.map((c) => [c.id, c.isCkd])).toEqual([["snomed", true], ["icd", true], ["dm", false]]);
  });

  it("leaves out resolved, refuted and encounter-only conditions", () => {
    const ckd = { system: SNOMED, code: "709044004" };
    const f = factsFromFhir({
      ...empty,
      conditions: [
        condition("resolved", ckd, { clinicalStatus: { coding: [{ code: "resolved" }] } }),
        condition("refuted", ckd, { verificationStatus: { coding: [{ code: "refuted" }] } }),
        condition("visit", ckd, { category: [{ coding: [{ code: "encounter-diagnosis" }] }] }),
      ],
    });
    expect(f.conditions).toEqual([]);
  });
});
