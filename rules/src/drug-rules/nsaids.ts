import { INGREDIENTS } from "../codes";
import { CHRONICITY_DAYS } from "../ckd-stage";
import { daysBetween, formatDate } from "../format";
import type { DrugRule } from "./types";

/** A fall to below three quarters of the current value counts as a significant recent drop. */
const RECENT_DROP_RATIO = 0.75;

export const nsaids: DrugRule = {
  id: "nsaid-kidney",
  name: "NSAIDs and kidney function",
  ingredients: INGREDIENTS.nsaids,
  source: "KDIGO 2024 Clinical Practice Guideline for the Evaluation and Management of CKD; KDIGO 2012 AKI guideline",
  evaluate(medication, { facts, assessment }) {
    const findings: ReturnType<DrugRule["evaluate"]> = [];
    const latest = assessment.latestEgfr;

    if (!latest) {
      findings.push({
        severity: "info",
        basis: "eGFR",
        summary: "No eGFR result: check kidney function before long-term use",
        detail: "NSAIDs can reduce kidney function. Check eGFR if this is more than a short course.",
      });
    } else {
      const egfr = Math.round(latest.value);
      if (egfr < 30) {
        findings.push({
          severity: "warning",
          basis: "eGFR",
          summary: `Avoid: eGFR ${egfr} (below 30)`,
          detail: `NSAIDs can cause acute kidney injury and further loss of kidney function, and should be avoided with eGFR below 30. Consider paracetamol (acetaminophen) or a topical NSAID. eGFR was ${egfr} on ${formatDate(latest.date)}.`,
        });
      } else if (egfr < 60) {
        findings.push({
          severity: "info",
          basis: "eGFR",
          summary: `Caution: eGFR ${egfr} (${assessment.gfr})`,
          detail: "Avoid long courses. Use the lowest dose for the shortest time and recheck kidney function.",
        });
      }

      // A recent fall that has since recovered: acute kidney injury the NSAID may have caused.
      const recentLow = assessment.egfr
        .filter((p) => p !== latest && daysBetween(p.date, latest.date) <= CHRONICITY_DAYS)
        .reduce<typeof latest | undefined>((low, p) => (!low || p.value < low.value ? p : low), undefined);
      if (recentLow && recentLow.value < latest.value * RECENT_DROP_RATIO) {
        findings.push({
          severity: "warning",
          basis: "eGFR",
          summary: `Recent drop: eGFR ${Math.round(recentLow.value)} on ${formatDate(recentLow.date)} (now ${egfr})`,
          detail: "Kidney function fell sharply in the last 3 months and has since recovered, which suggests acute kidney injury. Consider whether the NSAID contributed before continuing it.",
        });
      }
    }

    // The "triple whammy": an NSAID with an ACE inhibitor or ARB and a diuretic.
    const others = facts.medications.filter((m) => m.id !== medication.id);
    const raas = others.find((m) => m.ingredients.some((c) => (INGREDIENTS.aceInhibitorsAndArbs as readonly string[]).includes(c)));
    const diuretic = others.find((m) => m.ingredients.some((c) => (INGREDIENTS.diuretics as readonly string[]).includes(c)));
    if (raas && diuretic) {
      findings.push({
        severity: "warning",
        basis: "medication list",
        summary: `"Triple whammy": with ${raas.name} and ${diuretic.name}`,
        detail: "An NSAID taken with an ACE inhibitor or ARB and a diuretic markedly raises the risk of acute kidney injury. Avoid the combination if possible.",
      });
    }

    if (findings.length === 0 && latest) {
      findings.push({
        severity: "ok",
        basis: "eGFR",
        summary: `No kidney restriction: eGFR ${Math.round(latest.value)}`,
        detail: "Recheck kidney function if this becomes long-term use.",
      });
    }
    return findings;
  },
};
