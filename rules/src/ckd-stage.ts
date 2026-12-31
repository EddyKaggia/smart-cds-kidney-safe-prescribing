import type { ConditionFact, DatedValue, KidneyFacts } from "./facts";
import { daysBetween } from "./format";
import { ageOn, ckdEpi2021 } from "./kidney-function";

/**
 * CKD staging, following KDIGO 2024 (Kidney Int 2024;105(4S):S117-S314):
 * CKD is abnormal kidney structure or function present for more than 3 months, staged by GFR
 * category (G1 to G5) and albuminuria category (A1 to A3).
 */

export type GfrCategory = "G1" | "G2" | "G3a" | "G3b" | "G4" | "G5";
export type AlbuminuriaCategory = "A1" | "A2" | "A3";

export const GFR_CATEGORIES: readonly { category: GfrCategory; min: number; description: string }[] = [
  { category: "G1", min: 90, description: "Normal or high" },
  { category: "G2", min: 60, description: "Mildly decreased" },
  { category: "G3a", min: 45, description: "Mildly to moderately decreased" },
  { category: "G3b", min: 30, description: "Moderately to severely decreased" },
  { category: "G4", min: 15, description: "Severely decreased" },
  { category: "G5", min: 0, description: "Kidney failure" },
];

/** eGFR below this, or uACR at or above the albuminuria threshold, is a marker of CKD. */
export const REDUCED_EGFR_BELOW = 60;
export const RAISED_UACR_FROM = 30; // mg/g
/** "More than 3 months". */
export const CHRONICITY_DAYS = 90;

/**
 * GFR category of an eGFR in mL/min/1.73m². The value is rounded first, as labs report whole
 * numbers: a calculated 59.6 is reported, and staged, as 60.
 */
export function gfrCategory(egfr: number): GfrCategory {
  const rounded = Math.round(egfr);
  return (GFR_CATEGORIES.find((c) => rounded >= c.min) ?? GFR_CATEGORIES[GFR_CATEGORIES.length - 1]!).category;
}

/** Albuminuria category of a urine albumin:creatinine ratio in mg/g (A2 is 30 to 300). */
export function albuminuriaCategory(uacrMgG: number): AlbuminuriaCategory {
  if (uacrMgG < 30) return "A1";
  if (uacrMgG <= 300) return "A2";
  return "A3";
}

export interface EgfrPoint extends DatedValue {
  /** "reported" by the lab, or "calculated" here from creatinine with CKD-EPI 2021. */
  source: "reported" | "calculated";
}

/**
 * eGFR over time, oldest first: the lab's values, plus a CKD-EPI 2021 value for each creatinine
 * taken on a day with no reported eGFR (needs the patient's sex and full birth date).
 */
export function egfrSeries(facts: KidneyFacts): EgfrPoint[] {
  const points: EgfrPoint[] = facts.egfr.map((e) => ({ ...e, source: "reported" }));
  const reportedDays = new Set(facts.egfr.map((e) => e.date.slice(0, 10)));
  const { sex, birthDate } = facts.patient;
  if (sex) {
    for (const c of facts.creatinine) {
      if (reportedDays.has(c.date.slice(0, 10))) continue;
      const age = ageOn(birthDate, c.date);
      const egfr = age === undefined ? undefined : ckdEpi2021(c.value, age, sex);
      if (egfr !== undefined) points.push({ ...c, value: egfr, source: "calculated" });
    }
  }
  return points.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

/** The latest unbroken run of abnormal results, if the latest result is abnormal. */
export interface AbnormalRun {
  since: string;
  latest: string;
  days: number;
  /** Abnormal for more than 3 months, with no normal result in between. */
  persistent: boolean;
}

export function latestAbnormalRun(series: readonly DatedValue[], isAbnormal: (value: number) => boolean): AbnormalRun | undefined {
  const last = series[series.length - 1];
  if (!last || !isAbnormal(last.value)) return undefined;
  let first = last;
  for (let i = series.length - 2; i >= 0 && isAbnormal(series[i]!.value); i--) first = series[i]!;
  const days = daysBetween(first.date, last.date);
  return { since: first.date, latest: last.date, days, persistent: days > CHRONICITY_DAYS };
}

export type CkdStatus =
  /** No eGFR, creatinine or uACR to go on. */
  | "no-results"
  /** Latest results are normal (or G1/G2 without albuminuria, which is not CKD). */
  | "no-ckd"
  /** Abnormal now, but for 3 months or less: could be acute kidney injury. */
  | "unconfirmed"
  /** Abnormal for more than 3 months: meets the KDIGO definition. */
  | "ckd";

export interface CkdAssessment {
  status: CkdStatus;
  egfr: EgfrPoint[];
  latestEgfr?: EgfrPoint;
  gfr?: GfrCategory;
  latestUacr?: DatedValue;
  albuminuria?: AlbuminuriaCategory;
  /** e.g. "G4 A2", or "G3a" with no uACR. */
  stage?: string;
  reducedEgfr?: AbnormalRun;
  raisedUacr?: AbnormalRun;
  /** The CKD entry on the problem list, if there is one. */
  ckdOnProblemList?: ConditionFact;
  /** Meets the CKD criteria but CKD is not on the problem list. */
  problemListGap: boolean;
}

export function assessCkd(facts: KidneyFacts): CkdAssessment {
  const egfr = egfrSeries(facts);
  const latestEgfr = egfr[egfr.length - 1];
  const latestUacr = facts.uacr[facts.uacr.length - 1];
  const gfr = latestEgfr && gfrCategory(latestEgfr.value);
  const albuminuria = latestUacr && albuminuriaCategory(latestUacr.value);
  const reducedEgfr = latestAbnormalRun(egfr.map((p) => ({ ...p, value: Math.round(p.value) })), (v) => v < REDUCED_EGFR_BELOW);
  const raisedUacr = latestAbnormalRun(facts.uacr, (v) => v >= RAISED_UACR_FROM);

  const status: CkdStatus =
    !latestEgfr && !latestUacr ? "no-results"
    : reducedEgfr?.persistent || raisedUacr?.persistent ? "ckd"
    : reducedEgfr || raisedUacr ? "unconfirmed"
    : "no-ckd";

  const ckdOnProblemList = facts.conditions.find((c) => c.isCkd);
  return {
    status,
    egfr,
    ...(latestEgfr ? { latestEgfr, gfr } : {}),
    ...(latestUacr ? { latestUacr, albuminuria } : {}),
    ...(gfr ? { stage: albuminuria ? `${gfr} ${albuminuria}` : gfr } : {}),
    ...(reducedEgfr ? { reducedEgfr } : {}),
    ...(raisedUacr ? { raisedUacr } : {}),
    ...(ckdOnProblemList ? { ckdOnProblemList } : {}),
    problemListGap: status === "ckd" && !ckdOnProblemList,
  };
}
