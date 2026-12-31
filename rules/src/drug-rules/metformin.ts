import { INGREDIENTS } from "../codes";
import { daysBetween, formatDate } from "../format";
import type { DrugRule } from "./types";

export const metformin: DrugRule = {
  id: "metformin-egfr",
  name: "Metformin and eGFR",
  ingredients: INGREDIENTS.metformin,
  source: "FDA Drug Safety Communication: revised warnings for metformin in reduced kidney function (2016)",
  evaluate(_medication, { assessment, today }) {
    const latest = assessment.latestEgfr;
    if (!latest) {
      return [{
        severity: "info",
        basis: "eGFR",
        summary: "No eGFR result: check kidney function",
        detail: "Metformin needs an eGFR before starting and at least once a year while taking it.",
      }];
    }
    const egfr = Math.round(latest.value);
    const on = formatDate(latest.date);
    const findings: ReturnType<DrugRule["evaluate"]> = [];
    if (egfr < 30) {
      findings.push({
        severity: "critical",
        basis: "eGFR",
        summary: `Contraindicated: eGFR ${egfr} (below 30)`,
        detail: `Metformin is contraindicated when eGFR is below 30 mL/min/1.73m², because of the risk of lactic acidosis. eGFR was ${egfr} on ${on}.`,
      });
    } else if (egfr < 45) {
      findings.push({
        severity: "warning",
        basis: "eGFR",
        summary: `Review: eGFR ${egfr} (30 to 44)`,
        detail: `Starting metformin is not recommended with eGFR 30 to 45. For someone already taking it, review the benefit and risk. eGFR was ${egfr} on ${on}.`,
      });
    } else {
      findings.push({
        severity: "ok",
        basis: "eGFR",
        summary: `No change needed: eGFR ${egfr}`,
        detail: `Review if eGFR falls below 45. eGFR was ${egfr} on ${on}.`,
      });
    }
    if (daysBetween(latest.date, today) > 365) {
      findings.push({
        severity: "info",
        basis: "eGFR",
        summary: `eGFR is more than a year old (${on})`,
        detail: "Metformin needs an eGFR at least once a year. Check kidney function.",
      });
    }
    return findings;
  },
};

