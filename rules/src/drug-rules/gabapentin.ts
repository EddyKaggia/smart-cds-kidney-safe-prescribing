import { INGREDIENTS } from "../codes";
import { formatDate } from "../format";
import type { DrugRule } from "./types";

/** Daily dose by creatinine clearance, from the prescribing information. */
export const GABAPENTIN_DOSE_BANDS: readonly { minCrCl: number; range: string }[] = [
  { minCrCl: 60, range: "900 to 3600 mg/day" },
  { minCrCl: 30, range: "400 to 1400 mg/day" },
  { minCrCl: 15, range: "200 to 700 mg/day" },
  { minCrCl: 0, range: "100 to 300 mg/day" },
];

export const gabapentin: DrugRule = {
  id: "gabapentin-crcl",
  name: "Gabapentin dose by creatinine clearance",
  ingredients: INGREDIENTS.gabapentin,
  source: "Gabapentin (Neurontin) prescribing information: dosage adjustment in renal impairment",
  evaluate(medication, { crcl, assessment }) {
    if (!crcl.ok) {
      return [{
        severity: "info",
        basis: "CrCl",
        summary: "Cannot calculate creatinine clearance",
        detail: `Gabapentin is dosed by creatinine clearance (Cockcroft-Gault). Missing: ${crcl.missing.join(", ")}.`,
      }];
    }
    const value = Math.round(crcl.value);
    const band = GABAPENTIN_DOSE_BANDS.find((b) => value >= b.minCrCl) ?? GABAPENTIN_DOSE_BANDS[GABAPENTIN_DOSE_BANDS.length - 1]!;
    const egfr = assessment.latestEgfr ? Math.round(assessment.latestEgfr.value) : undefined;
    const basis = [
      `Creatinine clearance (Cockcroft-Gault) ${value} mL/min, from creatinine ${crcl.creatinine.value.toFixed(2)} mg/dL on ${formatDate(crcl.creatinine.date)}, weight ${Math.round(crcl.weight.value)} kg on ${formatDate(crcl.weight.date)} and age ${crcl.ageYears}.`,
      "Actual body weight overestimates clearance in obesity.",
      egfr !== undefined ? `The label doses by creatinine clearance, so the eGFR (${egfr}) is not used here.` : "",
      medication.dosage ? `Current dose: ${medication.dosage}.` : "",
    ].filter(Boolean).join(" ");

    return value >= 60
      ? [{ severity: "ok", basis: "CrCl", summary: `Usual dose range: CrCl ${value} mL/min (${band.range})`, detail: basis }]
      : [{ severity: "info", basis: "CrCl", summary: `Reduce dose: CrCl ${value} mL/min (${band.range})`, detail: basis }];
  },
};
