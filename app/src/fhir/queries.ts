import { LOINC, QUERY_LAB_CODES, TABLE_LAB_KINDS, labCodeOf, type LabCode } from "./codes";
import type { FhirSource } from "./source";

export interface LabResult {
  id: string;
  lab: LabCode;
  /** ISO date-time the specimen was taken (or the result issued, if that is all there is). */
  date: string | undefined;
  value: number | undefined;
  unit: string | undefined;
  /** Text for values that are not numbers, e.g. "<15" or "result to follow". */
  text: string | undefined;
  status: fhir4.Observation["status"];
}

const enc = encodeURIComponent;

/** Every result the rules use, in one search (US Core: patient + code). */
export function labQuery(patientId: string): string {
  const codes = QUERY_LAB_CODES.map((c) => `${LOINC}|${c.code}`).join(",");
  return `Observation?patient=${enc(patientId)}&code=${enc(codes)}&_sort=-date&_count=100`;
}

/** The problem list (US Core: patient + category). The rules keep only active entries. */
export function problemListQuery(patientId: string): string {
  return `Condition?patient=${enc(patientId)}&category=problem-list-item&_count=100`;
}

/** Active prescriptions (US Core: patient + status). */
export function medicationQuery(patientId: string): string {
  return `MedicationRequest?patient=${enc(patientId)}&status=active&_count=100`;
}

export function toLabResult(observation: fhir4.Observation): LabResult | undefined {
  const lab = labCodeOf(observation.code);
  if (!lab || !observation.id) return undefined;
  const quantity = observation.valueQuantity;
  return {
    id: observation.id,
    lab,
    date: observation.effectiveDateTime ?? observation.effectivePeriod?.start ?? observation.issued,
    value: quantity?.value,
    unit: quantity?.unit ?? quantity?.code,
    text: quantity ? undefined : (observation.valueString ?? observation.valueCodeableConcept?.text),
    status: observation.status,
  };
}

export async function loadObservations(source: FhirSource): Promise<fhir4.Observation[]> {
  const found = await source.search<fhir4.Observation>(labQuery(source.patientId));
  return found.filter((o) => o.resourceType === "Observation");
}

export async function loadConditions(source: FhirSource): Promise<fhir4.Condition[]> {
  const found = await source.search<fhir4.Condition>(problemListQuery(source.patientId));
  return found.filter((c) => c.resourceType === "Condition");
}

export async function loadMedicationRequests(source: FhirSource): Promise<fhir4.MedicationRequest[]> {
  const found = await source.search<fhir4.MedicationRequest>(medicationQuery(source.patientId));
  return found.filter((m) => m.resourceType === "MedicationRequest");
}

/** Kidney results for the table, newest first. Entered-in-error and cancelled results are left out. */
export function renalLabResults(observations: readonly fhir4.Observation[]): LabResult[] {
  return observations
    .filter((o) => o.status !== "entered-in-error" && o.status !== "cancelled")
    .map(toLabResult)
    .filter((r): r is LabResult => r !== undefined && TABLE_LAB_KINDS.has(r.lab.kind))
    // Sort here too: not every server honours _sort. By instant, not text: offsets differ.
    .sort((a, b) => timeOf(b) - timeOf(a));
}

function timeOf(result: LabResult): number {
  const t = result.date ? Date.parse(result.date) : NaN;
  return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
}

export function loadPatient(source: FhirSource): Promise<fhir4.Patient> {
  return source.read<fhir4.Patient>(`Patient/${source.patientId}`);
}
