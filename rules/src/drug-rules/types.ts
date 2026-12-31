import type { CkdAssessment } from "../ckd-stage";
import type { DatedValue, KidneyFacts, MedicationFact } from "../facts";

/** critical: contraindicated (a hard stop). warning: avoid or review. info: guidance. ok: checked, no change. */
export type Severity = "critical" | "warning" | "info" | "ok";

export const SEVERITY_ORDER: readonly Severity[] = ["critical", "warning", "info", "ok"];

export interface Finding {
  ruleId: string;
  severity: Severity;
  /** One line, with the patient's own value and the threshold, e.g. "Contraindicated: eGFR 24 (below 30)". */
  summary: string;
  detail: string;
  /** The measure the rule used: drug labels differ, and the clinician should see which. */
  basis: "eGFR" | "CrCl" | "medication list";
  source: string;
}

export type CrCl =
  | { ok: true; value: number; creatinine: DatedValue; weight: DatedValue; ageYears: number }
  | { ok: false; missing: string[] };

export interface RuleContext {
  facts: KidneyFacts;
  assessment: CkdAssessment;
  crcl: CrCl;
  /** ISO date the review is for. */
  today: string;
}

export interface DrugRule {
  id: string;
  name: string;
  /** RxNorm ingredient codes the rule applies to. */
  ingredients: readonly string[];
  source: string;
  evaluate(medication: MedicationFact, context: RuleContext): Omit<Finding, "ruleId" | "source">[];
}
