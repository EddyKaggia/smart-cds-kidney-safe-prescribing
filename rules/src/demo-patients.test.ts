/**
 * The curated demo patients in fhir-data/, run through the rules end to end. Each patient was
 * built to show one behaviour (fhir-data/README.md); these tests keep the data and the rules in
 * step.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { assessCkd } from "./ckd-stage";
import { reviewMedications } from "./drug-rules";
import { factsFromFhir } from "./facts";
import { populationEntry } from "./population";
import { plainLanguageSummary } from "./summary";

const TODAY = "2026-12-30";

function load(name: string) {
  const bundle = JSON.parse(
    readFileSync(new URL(`../../fhir-data/patients/kidney-${name}.json`, import.meta.url), "utf8"),
  ) as fhir4.Bundle;
  const resources = (bundle.entry ?? []).map((e) => e.resource!);
  const of = <T extends fhir4.Resource>(type: string) => resources.filter((r) => r.resourceType === type) as T[];
  const facts = factsFromFhir({
    patient: of<fhir4.Patient>("Patient")[0]!,
    observations: of("Observation"),
    conditions: of("Condition"),
    medicationRequests: of("MedicationRequest"),
  });
  const assessment = assessCkd(facts);
  const reviews = reviewMedications(facts, assessment, TODAY);
  const severityOf = (ingredient: string) => reviews.find((r) => r.medication.rxnorm.includes(ingredient))?.severity;
  return { facts, assessment, reviews, severityOf, summary: plainLanguageSummary(assessment, reviews) };
}

describe("Mr. Daniel Mensah: the README's story", () => {
  const p = load("mensah");

  it("is CKD G4 A2, abnormal for 18 months, and missing from the problem list", () => {
    expect(p.assessment.status).toBe("ckd");
    expect(p.assessment.stage).toBe("G4 A2");
    expect(p.assessment.problemListGap).toBe(true);
  });

  it("flags metformin (contraindicated) and ibuprofen (avoid, triple whammy)", () => {
    expect(p.severityOf("6809")).toBe("critical");
    const ibuprofen = p.reviews.find((r) => r.medication.rxnorm.includes("5640"))!;
    expect(ibuprofen.findings.map((f) => f.summary)).toEqual([
      "Avoid: eGFR 24 (below 30)",
      '"Triple whammy": with Lisinopril 20 mg tablet and Furosemide 40 mg tablet',
    ]);
    expect(p.severityOf("83367")).toBe("none");
  });

  it("has a handover summary", () => {
    expect(p.summary).toEqual([
      "CKD G4 A2: eGFR 24 on 1 Dec 2026, down from 52 in Jun 2025. Abnormal since Jun 2025.",
      "CKD is not on the problem list.",
      "2 medications need review: Metformin 1000 mg tablet (contraindicated), Ibuprofen 400 mg tablet (avoid).",
    ]);
  });
});

describe("Mrs. Grace Owusu: acute kidney injury, recovered", () => {
  const p = load("owusu");

  it("is not labelled CKD", () => {
    expect(p.assessment.status).toBe("no-ckd");
    expect(p.assessment.stage).toBe("G2 A1");
  });

  it("flags naproxen because of the recent drop", () => {
    const naproxen = p.reviews.find((r) => r.medication.rxnorm.includes("7258"))!;
    expect(naproxen.severity).toBe("warning");
    expect(naproxen.findings[0]!.summary).toBe("Recent drop: eGFR 28 on 10 Nov 2026 (now 76)");
  });
});

describe("Mr. Tomas Silva: creatinine only", () => {
  const p = load("silva");

  it("has eGFR calculated with CKD-EPI 2021: 52, 49, 46, persistent G3a", () => {
    expect(p.assessment.egfr.map((e) => [Math.round(e.value), e.source])).toEqual([
      [52, "calculated"], [49, "calculated"], [46, "calculated"],
    ]);
    expect(p.assessment.status).toBe("ckd");
    expect(p.assessment.stage).toBe("G3a A1");
  });

  it("doses gabapentin by creatinine clearance", () => {
    const gabapentin = p.reviews.find((r) => r.medication.rxnorm.includes("25480"))!;
    expect(gabapentin.findings[0]!.basis).toBe("CrCl");
    expect(gabapentin.findings[0]!.summary).toBe("Usual dose range: CrCl 64 mL/min (900 to 3600 mg/day)");
  });
});

describe("Ms. Aisha Rahman: normal kidney function", () => {
  const p = load("rahman");

  it("raises no false alarms", () => {
    expect(p.assessment.status).toBe("no-ckd");
    expect(p.assessment.problemListGap).toBe(false);
    expect(p.severityOf("6809")).toBe("ok");
    expect(p.summary).toEqual([
      "No CKD: eGFR 101 on 14 Sep 2026, uACR 12 mg/g.",
      "No medications flagged for kidney function.",
    ]);
  });
});

describe("Mrs. Mei Chen: G3b on full-dose metformin", () => {
  const p = load("chen");

  it("is CKD G3b A2, already on the problem list", () => {
    expect(p.assessment.status).toBe("ckd");
    expect(p.assessment.stage).toBe("G3b A2");
    expect(p.assessment.problemListGap).toBe(false);
  });

  it("is on the pharmacist's review list for metformin", () => {
    const entry = populationEntry(p.facts, TODAY)!;
    expect(entry.severity).toBe("warning");
    expect(entry.flagged.map((r) => r.findings[0]!.summary)).toEqual(["Review: eGFR 37 (30 to 44)"]);
  });
});

describe("Mr. Robert Keane: G3b, nothing to change", () => {
  const p = load("keane");

  it("is CKD G3b A1 and not on the review list: no flagged medication", () => {
    expect(p.assessment.stage).toBe("G3b A1");
    expect(p.reviews.every((r) => r.severity === "none")).toBe(true);
    expect(populationEntry(p.facts, TODAY)).toBeUndefined();
  });
});

describe("the review list across the demo patients", () => {
  it("lists Mr. Mensah (contraindicated) then Mrs. Chen (review), and no one else", () => {
    const names = ["mensah", "owusu", "silva", "rahman", "chen", "keane"];
    const listed = names.filter((n) => populationEntry(load(n).facts, TODAY));
    expect(listed).toEqual(["mensah", "chen"]);
    expect(populationEntry(load("mensah").facts, TODAY)!.severity).toBe("critical");
  });
});
