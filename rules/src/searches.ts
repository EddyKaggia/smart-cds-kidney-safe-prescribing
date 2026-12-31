import { LAB_CODES, LOINC } from "./codes";

/**
 * The FHIR searches the rules need, using US Core search parameters. Shared so that the app's
 * searches and the CDS Hooks service's prefetch templates ask for exactly the same data.
 *
 * `patient` is put into the query as given: the app passes an encoded patient ID, the CDS
 * service the prefetch token `{{context.patientId}}`.
 */

/** Every result the rules use, newest first. */
export function labSearch(patient: string): string {
  const codes = LAB_CODES.map((c) => `${LOINC}|${c.code}`).join(",");
  return `Observation?patient=${patient}&code=${encodeURIComponent(codes)}&_sort=-date&_count=100`;
}

/** The problem list. The rules keep only active entries. */
export function problemListSearch(patient: string): string {
  return `Condition?patient=${patient}&category=problem-list-item&_count=100`;
}

/** Active prescriptions. */
export function activeMedicationSearch(patient: string): string {
  return `MedicationRequest?patient=${patient}&status=active&_count=100`;
}
