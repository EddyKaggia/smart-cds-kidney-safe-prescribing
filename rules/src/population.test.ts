import { describe, expect, it } from "vitest";
import { ckdEpi2021 } from "./kidney-function";
import { comparePopulationEntries, populationCandidateSearches, populationEntry, type PopulationEntry } from "./population";
import { facts, medication, series } from "./test-helpers";

const TODAY = "2026-12-30";
const metformin = medication("m1", "6809", "Metformin 500 mg tablet");
const atorvastatin = medication("m2", "83367", "Atorvastatin 20 mg tablet");
const persistent = (latest: number) => series(["2026-01-10", latest + 3], ["2026-06-10", latest + 1], ["2026-12-01", latest]);

describe("the pharmacist's review list", () => {
  it("includes G3b or worse with a flagged medication", () => {
    const entry = populationEntry(facts({ egfr: persistent(37), medications: [metformin, atorvastatin] }), TODAY)!;
    expect(entry.assessment.gfr).toBe("G3b");
    expect(entry.severity).toBe("warning");
    expect(entry.flagged.map((r) => r.medication.name)).toEqual(["Metformin 500 mg tablet"]);
  });

  it("puts a contraindication first", () => {
    const entry = populationEntry(facts({ egfr: persistent(24), medications: [metformin] }), TODAY)!;
    expect(entry.severity).toBe("critical");
  });

  it.each([
    ["G3a (eGFR 46)", facts({ egfr: persistent(46), medications: [metformin] })],
    ["G3b with no flagged medication", facts({ egfr: persistent(38), medications: [atorvastatin] })],
    ["a low eGFR that has recovered", facts({ egfr: series(["2026-11-10", 28], ["2026-12-05", 76]), medications: [metformin] })],
    ["no eGFR at all", facts({ medications: [metformin] })],
  ])("leaves out %s", (_, patient) => {
    expect(populationEntry(patient, TODAY)).toBeUndefined();
  });

  it("rounds the eGFR before categorising, as the dashboard does: 44.6 is 45, G3a", () => {
    expect(populationEntry(facts({ egfr: persistent(44.6), medications: [metformin] }), TODAY)).toBeUndefined();
  });

  it("includes an unconfirmed (possibly acute) fall: dosing depends on current function", () => {
    const entry = populationEntry(facts({ egfr: series(["2026-12-01", 80], ["2026-12-20", 35]), medications: [metformin] }), TODAY)!;
    expect(entry.assessment.status).toBe("unconfirmed");
  });

  it("is sorted most urgent first, then by lowest eGFR", () => {
    const entries = [
      populationEntry(facts({ egfr: persistent(40), medications: [metformin] }), TODAY)!,
      populationEntry(facts({ egfr: persistent(33), medications: [metformin] }), TODAY)!,
      populationEntry(facts({ egfr: persistent(26), medications: [metformin] }), TODAY)!,
    ];
    expect([...entries].sort(comparePopulationEntries).map((e: PopulationEntry) => e.assessment.latestEgfr.value)).toEqual([26, 33, 40]);
  });
});

describe("candidate searches", () => {
  const [egfr, creatinine, molar] = populationCandidateSearches().map((s) => decodeURIComponent(s));

  it("find reported eGFRs below 45 under every accepted eGFR code, returning only the patient", () => {
    expect(egfr).toContain("value-quantity=lt45");
    expect(egfr).toContain(`http://loinc.org|98979-8`);
    expect(egfr).toContain(`http://loinc.org|33914-3`);
    expect(egfr).toContain("_elements=subject");
  });

  it("find creatinine high enough to calculate an eGFR below 45, in either unit", () => {
    expect(creatinine).toContain("http://loinc.org|2160-0");
    expect(creatinine).not.toContain("14682-9");
    expect(creatinine).toContain("value-quantity=gt1.0");
    expect(molar).toContain("http://loinc.org|14682-9");
    expect(molar).toContain("value-quantity=gt88");
  });

  it("use a creatinine threshold no adult with an eGFR below 45 falls under", () => {
    for (let age = 18; age <= 110; age++) {
      for (const sex of ["female", "male"] as const) expect(ckdEpi2021(1.0, age, sex)!).toBeGreaterThan(45);
    }
  });
});
