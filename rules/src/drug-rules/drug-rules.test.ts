import { describe, expect, it } from "vitest";
import { assessCkd } from "../ckd-stage";
import type { KidneyFacts } from "../facts";
import { facts, medication, series } from "../test-helpers";
import { creatinineClearance, reviewMedications } from "./index";

const TODAY = "2026-12-30";

function review(f: KidneyFacts) {
  return reviewMedications(f, assessCkd(f), TODAY);
}

function onlyReview(f: KidneyFacts) {
  const [first] = review(f);
  return first!;
}

describe("metformin", () => {
  const withEgfr = (egfr: number, date = "2026-12-01") =>
    onlyReview(facts({ egfr: series([date, egfr]), medications: [medication("m", "6809", "Metformin")] }));

  it.each([
    [29, "critical", "Contraindicated: eGFR 29 (below 30)"],
    [30, "warning", "Review: eGFR 30 (30 to 44)"],
    [44, "warning", "Review: eGFR 44 (30 to 44)"],
    [45, "ok", "No change needed: eGFR 45"],
  ] as const)("eGFR %d: %s", (egfr, severity, summary) => {
    const r = withEgfr(egfr);
    expect(r.severity).toBe(severity);
    expect(r.findings[0]!.summary).toBe(summary);
    expect(r.findings[0]!.source).toMatch(/FDA/);
  });

  it("asks for a yearly eGFR", () => {
    const r = withEgfr(70, "2025-11-01");
    expect(r.findings.map((f) => f.summary)).toContain("eGFR is more than a year old (1 Nov 2025)");
  });

  it("asks for an eGFR when there is none", () => {
    expect(onlyReview(facts({ medications: [medication("m", "6809")] })).findings[0]!.summary).toBe("No eGFR result: check kidney function");
  });
});

describe("NSAIDs", () => {
  const ibuprofen = medication("nsaid", "5640", "Ibuprofen");

  it("avoid below eGFR 30, caution in G3, no restriction from 60", () => {
    expect(onlyReview(facts({ egfr: series(["2026-12-01", 24]), medications: [ibuprofen] })).findings[0]!.summary).toBe("Avoid: eGFR 24 (below 30)");
    expect(onlyReview(facts({ egfr: series(["2026-12-01", 46]), medications: [ibuprofen] })).findings[0]!.summary).toBe("Caution: eGFR 46 (G3a)");
    const fine = onlyReview(facts({ egfr: series(["2026-12-01", 80]), medications: [ibuprofen] }));
    expect(fine.severity).toBe("ok");
  });

  it("warns of the triple whammy with an ACE inhibitor or ARB and a diuretic", () => {
    const reviews = review(facts({
      egfr: series(["2026-12-01", 80]),
      medications: [ibuprofen, medication("acei", "29046", "Lisinopril"), medication("loop", "4603", "Furosemide")],
    }));
    const nsaid = reviews.find((r) => r.medication.id === "nsaid")!;
    expect(nsaid.severity).toBe("warning");
    expect(nsaid.findings[0]!.summary).toBe('"Triple whammy": with Lisinopril and Furosemide');
    expect(nsaid.findings[0]!.basis).toBe("medication list");
  });

  it("not with only one of the two", () => {
    const reviews = review(facts({ egfr: series(["2026-12-01", 80]), medications: [ibuprofen, medication("acei", "29046")] }));
    expect(reviews.find((r) => r.medication.id === "nsaid")!.severity).toBe("ok");
  });

  it("warns of a recent drop that has recovered (acute kidney injury)", () => {
    const r = onlyReview(facts({
      egfr: series(["2026-08-20", 79], ["2026-11-10", 28], ["2026-11-14", 45], ["2026-12-05", 76]),
      medications: [medication("nap", "7258", "Naproxen")],
    }));
    expect(r.severity).toBe("warning");
    expect(r.findings[0]!.summary).toBe("Recent drop: eGFR 28 on 10 Nov 2026 (now 76)");
  });

  it("ignores a drop more than 3 months before the latest result", () => {
    const r = onlyReview(facts({ egfr: series(["2026-01-10", 28], ["2026-12-05", 76]), medications: [ibuprofen] }));
    expect(r.severity).toBe("ok");
  });
});

describe("gabapentin", () => {
  const gaba = medication("g", "25480", "Gabapentin");
  const withCreatinine = (scr: number, weight = 70) =>
    onlyReview(facts({ creatinine: series(["2026-10-30", scr]), weight: series(["2026-10-30", weight]), medications: [gaba] }));

  it("is dosed by creatinine clearance, not eGFR", () => {
    // 58-year-old man, 95 kg, creatinine 1.70: eGFR 46 (G3a) but CrCl 64, so the usual range.
    const r = onlyReview(facts({
      patient: { birthDate: "1968-05-21", sex: "male" },
      creatinine: series(["2026-10-30", 1.7]),
      weight: series(["2026-10-30", 95]),
      medications: [{ ...gaba, dosage: "300 mg by mouth three times daily" }],
    }));
    expect(r.severity).toBe("ok");
    expect(r.findings[0]!.summary).toBe("Usual dose range: CrCl 64 mL/min (900 to 3600 mg/day)");
    expect(r.findings[0]!.basis).toBe("CrCl");
    expect(r.findings[0]!.detail).toContain("the eGFR (46) is not used here");
    expect(r.findings[0]!.detail).toContain("Current dose: 300 mg by mouth three times daily.");
  });

  it.each([
    [1.6, "Reduce dose: CrCl 43 mL/min (400 to 1400 mg/day)"],
    [3.0, "Reduce dose: CrCl 23 mL/min (200 to 700 mg/day)"],
    [6.0, "Reduce dose: CrCl 11 mL/min (100 to 300 mg/day)"],
  ])("creatinine %d mg/dL: %s", (scr, summary) => {
    const r = withCreatinine(scr);
    expect(r.severity).toBe("info");
    expect(r.findings[0]!.summary).toBe(summary);
  });

  it("says what is missing when CrCl cannot be calculated", () => {
    const r = onlyReview(facts({ creatinine: series(["2026-10-30", 1.2]), medications: [gaba] }));
    expect(r.findings[0]!.detail).toContain("Missing: a body weight.");
  });
});

describe("reviewMedications", () => {
  it("lists every medication, most severe first, and those with no rule as none", () => {
    const reviews = review(facts({
      egfr: series(["2026-12-01", 24]),
      medications: [medication("statin", "83367", "Atorvastatin"), medication("ibu", "5640", "Ibuprofen"), medication("met", "6809", "Metformin")],
    }));
    expect(reviews.map((r) => [r.medication.name, r.severity])).toEqual([
      ["Metformin", "critical"],
      ["Ibuprofen", "warning"],
      ["Atorvastatin", "none"],
    ]);
  });
});

describe("creatinineClearance", () => {
  it("uses age on the day of the creatinine", () => {
    const crcl = creatinineClearance(facts({ creatinine: series(["2026-05-31", 1.0]), weight: series(["2026-01-01", 72]) }));
    expect(crcl.ok && crcl.ageYears).toBe(69);
  });

  it("lists everything that is missing", () => {
    expect(creatinineClearance(facts({ patient: {} }))).toEqual({ ok: false, missing: ["a creatinine result", "a body weight", "sex (male or female)"] });
  });
});
