/**
 * Converts results to the units the rules use: creatinine in mg/dL, uACR in mg/g, weight in kg.
 * Units are UCUM codes or the common ways labs write them. An unknown unit gives undefined, so a
 * value is never used in the wrong unit.
 */

const CREATININE_MG_DL_PER_UMOL_L = 1 / 88.42;
const UACR_MG_G_PER_MG_MMOL = 8.842;
const KG_PER_LB = 0.45359237;

function normalise(unit: string | undefined): string {
  return (unit ?? "").trim().toLowerCase().replace(/[µμ]/g, "u");
}

export function creatinineInMgDl(value: number, unit: string | undefined): number | undefined {
  switch (normalise(unit)) {
    case "mg/dl":
      return value;
    case "umol/l":
      return value * CREATININE_MG_DL_PER_UMOL_L;
    case "mmol/l":
      return value * 1000 * CREATININE_MG_DL_PER_UMOL_L;
    default:
      return undefined;
  }
}

export function uacrInMgG(value: number, unit: string | undefined): number | undefined {
  switch (normalise(unit)) {
    case "mg/g":
    case "ug/mg":
    case "mg/g{creat}":
      return value;
    case "mg/mmol":
    case "mg/mmol{creat}":
      return value * UACR_MG_G_PER_MG_MMOL;
    default:
      return undefined;
  }
}

export function weightInKg(value: number, unit: string | undefined): number | undefined {
  switch (normalise(unit)) {
    case "kg":
      return value;
    case "g":
      return value / 1000;
    case "[lb_av]":
    case "lb":
    case "lbs":
      return value * KG_PER_LB;
    default:
      return undefined;
  }
}
