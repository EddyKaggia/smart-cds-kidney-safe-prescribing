import { RXNORM, ingredientsOf, isCkdCode, labCodeOf } from "./codes";
import type { Sex } from "./kidney-function";
import { creatinineInMgDl, uacrInMgG, weightInKg } from "./units";

/**
 * What the rules know about a patient, in fixed units and without FHIR's variety. The app and the
 * CDS Hooks service both build this from FHIR resources with factsFromFhir, so they see the same
 * patient the same way.
 */
export interface KidneyFacts {
  patient: { birthDate?: string; sex?: Sex };
  /** Each series is oldest first. */
  egfr: DatedValue[]; // mL/min/1.73m², as the lab reported it
  creatinine: DatedValue[]; // mg/dL
  uacr: DatedValue[]; // mg/g
  potassium: DatedValue[]; // mmol/L
  weight: DatedValue[]; // kg
  medications: MedicationFact[];
  /** Active problem-list conditions. */
  conditions: ConditionFact[];
}

export interface DatedValue {
  /** ISO date or date-time. */
  date: string;
  value: number;
  /** The Observation it came from, so a display can link to it. */
  observationId?: string;
}

export interface MedicationFact {
  id: string;
  name: string;
  /** RxNorm codes on the medication, as sent (ingredient or product level). */
  rxnorm: string[];
  /** The RxNorm ingredient codes the rules know, found from codes or names (codes.ts, ingredientsOf). What the rules match. */
  ingredients: string[];
  dosage?: string;
  authoredOn?: string;
}

export interface ConditionFact {
  id: string;
  name: string;
  isCkd: boolean;
}

export interface FhirInputs {
  patient: fhir4.Patient;
  observations: fhir4.Observation[];
  conditions: fhir4.Condition[];
  medicationRequests: fhir4.MedicationRequest[];
}

/** Results only count once they are final: preliminary values may still change. */
const USABLE_RESULT = new Set(["final", "amended", "corrected"]);
/** Intents that are an actual prescription, not a proposal. */
const PRESCRIBED_INTENT = new Set(["order", "original-order", "reflex-order", "filler-order", "instance-order", "plan"]);
const ACTIVE_CLINICAL = new Set(["active", "recurrence", "relapse"]);
const NOT_TRUE = new Set(["refuted", "entered-in-error"]);

export function factsFromFhir(inputs: FhirInputs): KidneyFacts {
  const facts: KidneyFacts = {
    patient: {
      ...(inputs.patient.birthDate ? { birthDate: inputs.patient.birthDate } : {}),
      ...(inputs.patient.gender === "female" || inputs.patient.gender === "male" ? { sex: inputs.patient.gender } : {}),
    },
    egfr: [],
    creatinine: [],
    uacr: [],
    potassium: [],
    weight: [],
    medications: [],
    conditions: [],
  };

  for (const o of inputs.observations) {
    if (o.resourceType !== "Observation" || !USABLE_RESULT.has(o.status)) continue;
    const lab = labCodeOf(o.code);
    const date = o.effectiveDateTime ?? o.effectivePeriod?.start ?? o.issued;
    const quantity = o.valueQuantity;
    if (!lab || !date || quantity?.value === undefined) continue;
    // Only plain values: "<15" or ">90" (a comparator) is not a number the rules can stage.
    if (quantity.comparator) continue;
    const unit = quantity.code ?? quantity.unit;
    const value =
      lab.kind === "creatinine" ? creatinineInMgDl(quantity.value, unit)
      : lab.kind === "uacr" ? uacrInMgG(quantity.value, unit)
      : lab.kind === "weight" ? weightInKg(quantity.value, unit)
      : quantity.value;
    if (value === undefined) continue;
    facts[lab.kind].push({ date, value, ...(o.id ? { observationId: o.id } : {}) });
  }
  for (const series of [facts.egfr, facts.creatinine, facts.uacr, facts.potassium, facts.weight]) {
    series.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  }

  for (const m of inputs.medicationRequests) {
    if (m.resourceType !== "MedicationRequest" || m.status !== "active" || !PRESCRIBED_INTENT.has(m.intent)) continue;
    // The medication is coded on the request, or in a Medication it contains ("#id"). A
    // reference to a separate Medication resource is not fetched: its display text is used.
    const contained = m.medicationReference?.reference?.startsWith("#")
      ? m.contained?.find((r): r is fhir4.Medication => r.resourceType === "Medication" && `#${r.id}` === m.medicationReference!.reference)
      : undefined;
    const concept = m.medicationCodeableConcept ?? contained?.code;
    const rxnorm = (concept?.coding ?? []).filter((c) => c.system === RXNORM && c.code).map((c) => c.code!);
    const name = concept?.text ?? concept?.coding?.find((c) => c.display)?.display ?? m.medicationReference?.display ?? "Unnamed medication";
    const dosage = m.dosageInstruction?.map((d) => d.text).filter(Boolean).join("; ");
    facts.medications.push({
      id: m.id ?? name,
      name,
      rxnorm,
      ingredients: ingredientsOf(rxnorm, [concept?.text, ...(concept?.coding ?? []).map((c) => c.display), m.medicationReference?.display]),
      ...(dosage ? { dosage } : {}),
      ...(m.authoredOn ? { authoredOn: m.authoredOn } : {}),
    });
  }

  for (const c of inputs.conditions) {
    if (c.resourceType !== "Condition") continue;
    const clinical = c.clinicalStatus?.coding?.[0]?.code;
    const verification = c.verificationStatus?.coding?.[0]?.code;
    if (!clinical || !ACTIVE_CLINICAL.has(clinical) || (verification && NOT_TRUE.has(verification))) continue;
    // Problem-list items only; a condition with no category at all is given the benefit of the doubt.
    const categories = (c.category ?? []).flatMap((cat) => cat.coding ?? []).map((cd) => cd.code);
    if (categories.length > 0 && !categories.includes("problem-list-item")) continue;
    const coding = c.code?.coding ?? [];
    facts.conditions.push({
      id: c.id ?? "",
      name: c.code?.text ?? coding.find((cd) => cd.display)?.display ?? "Unnamed condition",
      isCkd: coding.some((cd) => isCkdCode(cd.system, cd.code)),
    });
  }

  return facts;
}
