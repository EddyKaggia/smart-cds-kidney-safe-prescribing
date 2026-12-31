import { RULES_VERSION, RXNORM, SNOMED, type Finding, type GfrCategory, type Severity } from "@kidney/rules";
import type { Card, Coding, Link } from "./cds-hooks";

/** Codes for the rule a card came from, and for override reasons, so feedback can be counted per rule. */
export const RULE_SYSTEM = "https://github.com/EddyKaggia/smart-cds-kidney-safe-prescribing/rule";
export const OVERRIDE_SYSTEM = "https://github.com/EddyKaggia/smart-cds-kidney-safe-prescribing/override-reason";

export const OVERRIDE_REASONS: Coding[] = [
  { system: OVERRIDE_SYSTEM, code: "benefit-outweighs-risk", display: "Benefit outweighs risk for this patient" },
  { system: OVERRIDE_SYSTEM, code: "specialist-advice", display: "On specialist (renal) advice" },
  { system: OVERRIDE_SYSTEM, code: "short-course", display: "Short course, will monitor" },
  { system: OVERRIDE_SYSTEM, code: "result-not-current", display: "Kidney result does not reflect current function" },
];

export const SOURCE_LABEL = `Kidney-Safe Prescribing (rules ${RULES_VERSION})`;

export const SUMMARY_LIMIT = 140;

export function limit(text: string, max = SUMMARY_LIMIT): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

export function indicatorFor(severity: Severity): Card["indicator"] | undefined {
  return severity === "critical" ? "critical" : severity === "warning" ? "warning" : severity === "info" ? "info" : undefined;
}

/** One finding as markdown: what, why, and on what evidence. */
export function findingMarkdown(f: Finding): string {
  return `**${f.summary}**\n\n${f.detail}\n\n*Based on ${f.basis}. Source: ${f.source}.*`;
}

export function dashboardLink(appLaunchUrl: string): Link {
  return { label: "Open Kidney Dashboard", url: appLaunchUrl, type: "smart" };
}

export function ruleTopic(ruleId: string): Coding {
  return { system: RULE_SYSTEM, code: ruleId };
}

/** The alternative suggested for an NSAID: acetaminophen (paracetamol), RxNorm ingredient 161. */
export function acetaminophenOrder(draft: fhir4.MedicationRequest, patientId: string): fhir4.MedicationRequest {
  return {
    resourceType: "MedicationRequest",
    status: "draft",
    intent: "order",
    subject: draft.subject ?? { reference: `Patient/${patientId}` },
    ...(draft.encounter ? { encounter: draft.encounter } : {}),
    ...(draft.requester ? { requester: draft.requester } : {}),
    medicationCodeableConcept: {
      coding: [{ system: RXNORM, code: "161", display: "acetaminophen" }],
      text: "Acetaminophen (paracetamol) 500 mg tablet",
    },
    dosageInstruction: [{ text: "500 mg to 1 g by mouth every 6 hours as needed for pain; no more than 3 g a day" }],
  };
}

/** SNOMED CT codes for CKD by G category, for the "add to problem list" suggestion. */
export const CKD_STAGE_CODES: Record<GfrCategory, { code: string; display: string }> = {
  G1: { code: "431855005", display: "Chronic kidney disease stage 1" },
  G2: { code: "431856006", display: "Chronic kidney disease stage 2" },
  G3a: { code: "700378005", display: "Chronic kidney disease stage 3A" },
  G3b: { code: "700379002", display: "Chronic kidney disease stage 3B" },
  G4: { code: "431857002", display: "Chronic kidney disease stage 4" },
  G5: { code: "433146000", display: "Chronic kidney disease stage 5" },
};

export function ckdCondition(gfr: GfrCategory, patientId: string, encounterId: string | undefined, today: string): fhir4.Condition {
  const stage = CKD_STAGE_CODES[gfr];
  return {
    resourceType: "Condition",
    clinicalStatus: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/condition-clinical", code: "active" }] },
    verificationStatus: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/condition-ver-status", code: "confirmed" }] },
    category: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/condition-category", code: "problem-list-item", display: "Problem List Item" }] }],
    code: { coding: [{ system: SNOMED, code: stage.code, display: stage.display }], text: stage.display },
    subject: { reference: `Patient/${patientId}` },
    ...(encounterId ? { encounter: { reference: `Encounter/${encounterId}` } } : {}),
    recordedDate: today,
  };
}
