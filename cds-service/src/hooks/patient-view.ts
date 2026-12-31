import { assessCkd, factsFromFhir, formatDate, formatMonth, type FhirInputs } from "@kidney/rules";
import { SOURCE_LABEL, ckdCondition, dashboardLink, limit, ruleTopic } from "../cards";
import type { IssuedCard } from "./order-sign";

export interface PatientViewContext {
  patientId: string;
  encounterId?: string | undefined;
  today: string;
  appLaunchUrl: string;
  newId: () => string;
}

export const PROBLEM_LIST_RULE = "ckd-problem-list";

/**
 * One information card when the patient meets the KDIGO definition of CKD (abnormal for more than
 * 3 months) but CKD is not on the problem list, with a suggestion to add it. Nothing otherwise:
 * opening a chart should not be interrupted without a reason.
 */
export function patientViewCards(inputs: FhirInputs, context: PatientViewContext): IssuedCard[] {
  const assessment = assessCkd(factsFromFhir(inputs));
  if (!assessment.problemListGap || !assessment.gfr) return [];

  const latest = assessment.latestEgfr;
  const run = assessment.reducedEgfr?.persistent ? assessment.reducedEgfr : assessment.raisedUacr;
  const evidence = [
    latest && `eGFR ${Math.round(latest.value)} on ${formatDate(latest.date)}`,
    assessment.latestUacr && `uACR ${Math.round(assessment.latestUacr.value)} mg/g on ${formatDate(assessment.latestUacr.date)}`,
  ].filter(Boolean).join(", ");
  const condition = ckdCondition(assessment.gfr, context.patientId, context.encounterId, context.today);

  return [{
    ruleIds: [PROBLEM_LIST_RULE],
    card: {
      uuid: context.newId(),
      summary: limit(`Meets the criteria for CKD ${assessment.stage}, which is not on the problem list`),
      detail: [
        `**${evidence}.** Abnormal since ${run ? formatMonth(run.since) : "more than 3 months ago"}, so this meets the KDIGO definition of chronic kidney disease (abnormal for more than 3 months).`,
        "Recording CKD helps other clinicians and other decision support, such as renal dose checks, see it.",
        "*Source: KDIGO 2024 Clinical Practice Guideline for the Evaluation and Management of CKD.*",
      ].join("\n\n"),
      indicator: "info",
      source: { label: SOURCE_LABEL, topic: ruleTopic(PROBLEM_LIST_RULE) },
      suggestions: [{
        label: `Add "${condition.code!.text}" to the problem list`,
        uuid: context.newId(),
        isRecommended: true,
        actions: [{ type: "create", description: `Add ${condition.code!.text} to the problem list`, resource: condition }],
      }],
      selectionBehavior: "at-most-one",
      links: [dashboardLink(context.appLaunchUrl)],
    },
  }];
}
