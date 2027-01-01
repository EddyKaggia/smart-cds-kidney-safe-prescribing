import { assessCkd, type CkdAssessment, type EgfrPoint, type GfrCategory } from "./ckd-stage";
import { LAB_CODES, LOINC } from "./codes";
import { reviewMedications, SEVERITY_ORDER, type MedicationReview } from "./drug-rules";
import type { KidneyFacts } from "./facts";

/**
 * The pharmacist's review list (CLINICAL_GUIDE part 3): patients whose latest eGFR is in KDIGO
 * G3b or worse (below 45) and who have at least one active medication the rules flag as a
 * warning or contraindicated. The population job applies this to each candidate patient.
 */
export const POPULATION_EGFR_BELOW = 45;
const POPULATION_CATEGORIES: readonly GfrCategory[] = ["G3b", "G4", "G5"];
const FLAGGED = new Set(["critical", "warning"]);

export interface PopulationEntry {
  assessment: CkdAssessment & { latestEgfr: EgfrPoint; gfr: GfrCategory };
  /** The medications that put the patient on the list, most severe first. */
  flagged: MedicationReview[];
  severity: "critical" | "warning";
}

/** The patient's entry on the review list, or undefined if they do not belong on it. */
export function populationEntry(facts: KidneyFacts, today: string): PopulationEntry | undefined {
  const assessment = assessCkd(facts);
  if (!assessment.latestEgfr || !assessment.gfr || !POPULATION_CATEGORIES.includes(assessment.gfr)) return undefined;
  const flagged = reviewMedications(facts, assessment, today).filter((r) => FLAGGED.has(r.severity));
  const first = flagged[0];
  if (!first) return undefined;
  return {
    assessment: assessment as PopulationEntry["assessment"],
    flagged,
    severity: first.severity as PopulationEntry["severity"],
  };
}

/** Most urgent first: contraindicated before warnings, then the lowest eGFR. */
export function comparePopulationEntries(a: PopulationEntry, b: PopulationEntry): number {
  return SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity)
    || a.assessment.latestEgfr.value - b.assessment.latestEgfr.value;
}

/**
 * Cross-patient searches that find the candidates: anyone with a reported eGFR below 45, or a
 * serum creatinine high enough that the calculated eGFR could be below 45. Each candidate is then
 * checked with populationEntry on all their data, because a low result may be old (an acute
 * kidney injury that recovered, say). `_elements=subject` keeps the responses small.
 *
 * Creatinine above 1.0 mg/dL (88 µmol/L): an eGFR of 45 by CKD-EPI 2021 needs a creatinine of
 * at least 1.04 mg/dL at any adult age up to 110 (the lowest is a woman of 110), so this catches
 * every creatinine-only patient, at the cost of some extra candidates.
 */
export function populationCandidateSearches(): string[] {
  const codes = (kind: string, unit?: string) =>
    LAB_CODES.filter((c) => c.kind === kind && (unit === undefined || isMolar(c.code) === (unit === "umol/L")))
      .map((c) => `${LOINC}|${c.code}`).join(",");
  const search = (code: string, value: string) =>
    `Observation?code=${encodeURIComponent(code)}&value-quantity=${value}&_elements=subject&_count=200`;
  return [
    search(codes("egfr"), `lt${POPULATION_EGFR_BELOW}`),
    search(codes("creatinine", "mg/dL"), "gt1.0"),
    search(codes("creatinine", "umol/L"), "gt88"),
  ];
}

/** LOINC 14682-9 is creatinine in µmol/L (molar); the others are mass concentration. */
const isMolar = (code: string) => code === "14682-9";
