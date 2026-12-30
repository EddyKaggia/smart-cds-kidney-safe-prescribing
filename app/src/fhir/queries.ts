import { LOINC, RENAL_LAB_CODES, labCodeOf, type LabCode } from "./codes";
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

export function renalLabQuery(patientId: string): string {
  const codes = RENAL_LAB_CODES.map((c) => `${LOINC}|${c.code}`).join(",");
  return `Observation?patient=${encodeURIComponent(patientId)}&code=${encodeURIComponent(codes)}&_sort=-date&_count=100`;
}

export function toLabResult(observation: fhir4.Observation): LabResult | undefined {
  const lab = labCodeOf(observation);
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

/** Kidney labs for the patient, newest first. Entered-in-error and cancelled results are left out. */
export async function loadRenalLabs(source: FhirSource): Promise<LabResult[]> {
  const observations = await source.search<fhir4.Observation>(renalLabQuery(source.patientId));
  return observations
    .filter((o) => o.resourceType === "Observation" && o.status !== "entered-in-error" && o.status !== "cancelled")
    .map(toLabResult)
    .filter((r): r is LabResult => r !== undefined)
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
