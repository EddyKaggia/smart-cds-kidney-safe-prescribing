import type { CkdAssessment } from "../ckd-stage";
import type { KidneyFacts, MedicationFact } from "../facts";
import { ageOn, cockcroftGault } from "../kidney-function";
import { gabapentin } from "./gabapentin";
import { metformin } from "./metformin";
import { nsaids } from "./nsaids";
import { SEVERITY_ORDER, type CrCl, type DrugRule, type Finding, type RuleContext, type Severity } from "./types";

export * from "./types";
export { GABAPENTIN_DOSE_BANDS } from "./gabapentin";

/** The rule catalogue. Adding a drug means adding one reviewed rule here, with its source. */
export const DRUG_RULES: readonly DrugRule[] = [metformin, nsaids, gabapentin];

export interface MedicationReview {
  medication: MedicationFact;
  findings: Finding[];
  /** The most severe finding, or "none" when no rule covers the medication. */
  severity: Severity | "none";
}

/** Creatinine clearance from the latest creatinine and the latest weight. */
export function creatinineClearance(facts: KidneyFacts): CrCl {
  const creatinine = facts.creatinine[facts.creatinine.length - 1];
  const weight = facts.weight[facts.weight.length - 1];
  const { sex, birthDate } = facts.patient;
  const ageYears = creatinine ? ageOn(birthDate, creatinine.date) : undefined;
  const missing = [
    !creatinine && "a creatinine result",
    !weight && "a body weight",
    !sex && "sex (male or female)",
    creatinine && ageYears === undefined && "a full date of birth",
  ].filter((m): m is string => Boolean(m));
  if (missing.length > 0 || !creatinine || !weight || !sex || ageYears === undefined) return { ok: false, missing };
  const value = cockcroftGault(creatinine.value, ageYears, weight.value, sex);
  return value === undefined ? { ok: false, missing: ["an adult patient"] } : { ok: true, value, creatinine, weight, ageYears };
}

function rulesFor(medication: MedicationFact): DrugRule[] {
  return DRUG_RULES.filter((r) => r.ingredients.some((code) => medication.ingredients.includes(code)));
}

export function worstSeverity(findings: readonly Finding[]): Severity | "none" {
  for (const s of SEVERITY_ORDER) if (findings.some((f) => f.severity === s)) return s;
  return "none";
}

/** Each active medication with what the rules say about it: most severe first, then by name. */
export function reviewMedications(facts: KidneyFacts, assessment: CkdAssessment, today: string): MedicationReview[] {
  const context: RuleContext = { facts, assessment, crcl: creatinineClearance(facts), today };
  const rank = (s: Severity | "none") => (s === "none" ? SEVERITY_ORDER.length : SEVERITY_ORDER.indexOf(s));
  return facts.medications
    .map((medication) => {
      const findings = rulesFor(medication)
        .flatMap((rule) => rule.evaluate(medication, context).map((f) => ({ ...f, ruleId: rule.id, source: rule.source })))
        .sort((a, b) => rank(a.severity) - rank(b.severity));
      return { medication, findings, severity: worstSeverity(findings) };
    })
    .sort((a, b) => rank(a.severity) - rank(b.severity) || a.medication.name.localeCompare(b.medication.name));
}
