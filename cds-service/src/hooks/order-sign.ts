import {
  INGREDIENTS,
  assessCkd,
  factsFromFhir,
  reviewMedications,
  worstSeverity,
  type Finding,
  type FhirInputs,
  type MedicationFact,
} from "@kidney/rules";
import type { Card, Suggestion } from "../cds-hooks";
import {
  OVERRIDE_REASONS,
  SOURCE_LABEL,
  acetaminophenOrder,
  dashboardLink,
  findingMarkdown,
  indicatorFor,
  limit,
  ruleTopic,
} from "../cards";

export interface OrderSignContext {
  patientId: string;
  today: string;
  appLaunchUrl: string;
  newId: () => string;
}

export interface IssuedCard {
  card: Card;
  ruleIds: string[];
}

/**
 * Drafts are reviewed as if already prescribed, which is the question at the moment of signing.
 * Some clients leave out `intent` (required in FHIR) on a draft, so a missing one counts as an order.
 */
function asPrescribed(draft: fhir4.MedicationRequest): fhir4.MedicationRequest {
  return { ...draft, status: "active", intent: !draft.intent || draft.intent === "proposal" ? "order" : draft.intent };
}

const key = (medicationId: string, f: Finding) => `${medicationId}|${f.ruleId}|${f.summary}`;

/**
 * Cards for what signing these orders would change. The rules review the patient's medications
 * with and without the drafts; a card is shown only for findings that the drafts bring in. So a
 * new NSAID gets its own card, a new diuretic that completes a "triple whammy" with an NSAID the
 * patient already takes gets a card about that NSAID, and an existing problem that the order does
 * not change is not repeated at every signature (alert fatigue). Findings that need no change
 * ("ok") never make a card.
 */
export function orderSignCards(inputs: FhirInputs, drafts: readonly fhir4.MedicationRequest[], context: OrderSignContext): IssuedCard[] {
  const current = factsFromFhir(inputs);
  const draftFacts = factsFromFhir({ ...inputs, medicationRequests: drafts.map(asPrescribed) }).medications;
  const draftById = new Map(drafts.filter((d) => d.id).map((d) => [d.id!, d]));
  const withDrafts = { ...current, medications: [...current.medications, ...draftFacts] };

  const assessment = assessCkd(current);
  const before = new Set(reviewMedications(current, assessment, context.today).flatMap((r) => r.findings.map((f) => key(r.medication.id, f))));
  const after = reviewMedications(withDrafts, assessment, context.today);

  const cards: IssuedCard[] = [];
  for (const review of after) {
    const findings = review.findings.filter((f) => f.severity !== "ok" && !before.has(key(review.medication.id, f)));
    const severity = worstSeverity(findings);
    const indicator = severity === "none" ? undefined : indicatorFor(severity);
    if (!indicator) continue;
    const draft = draftById.get(review.medication.id);
    const suggestions = draft ? suggestionsFor(review.medication, draft, findings, context) : [];
    const first = findings[0]!;
    const card: Card = {
      uuid: context.newId(),
      summary: limit(`${review.medication.name}: ${first.summary}`),
      detail: [
        ...(draft ? [] : [`*Already prescribed. This order would add:*`]),
        ...findings.map(findingMarkdown),
      ].join("\n\n"),
      indicator,
      source: { label: SOURCE_LABEL, topic: ruleTopic(first.ruleId) },
      ...(suggestions.length > 0 ? { suggestions, selectionBehavior: "at-most-one" as const } : {}),
      ...(indicator !== "info" ? { overrideReasons: OVERRIDE_REASONS } : {}),
      links: [dashboardLink(context.appLaunchUrl)],
    };
    cards.push({ card, ruleIds: [...new Set(findings.map((f) => f.ruleId))] });
  }
  return cards;
}

function suggestionsFor(medication: MedicationFact, draft: fhir4.MedicationRequest, findings: readonly Finding[], context: OrderSignContext): Suggestion[] {
  const remove = {
    type: "delete" as const,
    description: `Remove the ${medication.name} order`,
    resourceId: [`MedicationRequest/${draft.id}`],
  };
  const isNsaid = medication.ingredients.some((c) => (INGREDIENTS.nsaids as readonly string[]).includes(c));
  const hardStop = findings.some((f) => f.severity === "critical" || f.severity === "warning");
  if (!hardStop) return [];
  const suggestions: Suggestion[] = [];
  if (isNsaid) {
    suggestions.push({
      label: "Replace with acetaminophen (paracetamol)",
      uuid: context.newId(),
      isRecommended: true,
      actions: [remove, { type: "create", description: "Order acetaminophen (paracetamol) instead", resource: acetaminophenOrder(draft, context.patientId) }],
    });
  }
  suggestions.push({ label: `Remove the ${medication.name} order`, uuid: context.newId(), isRecommended: !isNsaid, actions: [remove] });
  return suggestions;
}
