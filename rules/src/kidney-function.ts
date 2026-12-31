/**
 * Kidney function equations. Pure functions of the inputs, with the units in the names, so a
 * reviewer can check each one against its source.
 */

export type Sex = "female" | "male";

/**
 * eGFR in mL/min/1.73m² from serum creatinine, with the 2021 CKD-EPI equation (race-free).
 * Source: Inker LA et al. New creatinine- and cystatin C-based equations to estimate GFR without
 * race. N Engl J Med 2021;385:1737-49.
 *
 * Returns undefined outside the equation's validated population (adults) or for an impossible
 * creatinine.
 */
export function ckdEpi2021(creatinineMgDl: number, ageYears: number, sex: Sex): number | undefined {
  if (!(creatinineMgDl > 0) || !(ageYears >= 18)) return undefined;
  const female = sex === "female";
  const kappa = female ? 0.7 : 0.9;
  const alpha = female ? -0.241 : -0.302;
  const ratio = creatinineMgDl / kappa;
  return 142 * Math.min(ratio, 1) ** alpha * Math.max(ratio, 1) ** -1.2 * 0.9938 ** ageYears * (female ? 1.012 : 1);
}

/**
 * Creatinine clearance in mL/min with the Cockcroft-Gault equation, which many drug labels use
 * for dose adjustment instead of eGFR. Uses the weight given (actual body weight here), which
 * overestimates clearance in people with obesity.
 * Source: Cockcroft DW, Gault MH. Prediction of creatinine clearance from serum creatinine.
 * Nephron 1976;16:31-41.
 */
export function cockcroftGault(creatinineMgDl: number, ageYears: number, weightKg: number, sex: Sex): number | undefined {
  if (!(creatinineMgDl > 0) || !(ageYears >= 18) || !(weightKg > 0)) return undefined;
  return ((140 - ageYears) * weightKg) / (72 * creatinineMgDl) * (sex === "female" ? 0.85 : 1);
}

/** Whole years between a full birth date (YYYY-MM-DD) and a date, or undefined if either is partial. */
export function ageOn(birthDate: string | undefined, onDate: string): number | undefined {
  const birth = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate ?? "");
  const on = /^(\d{4})-(\d{2})-(\d{2})/.exec(onDate);
  if (!birth || !on) return undefined;
  const [by, bm, bd] = birth.slice(1).map(Number) as [number, number, number];
  const [y, m, d] = on.slice(1).map(Number) as [number, number, number];
  let age = y - by;
  if (m < bm || (m === bm && d < bd)) age--;
  return age;
}
