import {
  activeMedicationSearch, ageOn, comparePopulationEntries, factsFromFhir, labSearch, populationCandidateSearches,
  populationEntry, problemListSearch, RULES_VERSION, type Severity,
} from "@kidney/rules";
import { within, type FhirReader } from "./fhir";

/** One row of the pharmacist's review list. */
export interface ReviewListRow {
  patientId: string;
  name: string;
  age?: number;
  mrn?: string;
  stage: string;
  /** "ckd", or "unconfirmed" when the fall is 3 months old or less (could be acute). */
  status: string;
  latestEgfr: { value: number; date: string; calculated: boolean };
  problemListGap: boolean;
  severity: "critical" | "warning";
  medications: { name: string; severity: Severity | "none"; summary: string }[];
}

export interface ReviewList {
  generatedAt: string;
  rulesVersion: string;
  fhirServer: string;
  /** Patients found by the candidate searches. */
  candidates: number;
  /** Candidates whose data could not be read; they are counted, not named. */
  failed: number;
  durationMs: number;
  rows: ReviewListRow[];
}

export interface JobOptions {
  fhir: FhirReader;
  fhirBaseUrl: string;
  concurrency: number;
  today: string;
  now?: () => number;
}

/** Patient IDs from search results' subject references, relative ("Patient/1") or on this server. */
export function patientIds(resources: readonly fhir4.Resource[], fhirBaseUrl: string): string[] {
  const ids = new Set<string>();
  for (const r of resources) {
    let ref = (r as fhir4.Observation).subject?.reference;
    if (!ref) continue;
    if (/^https?:/.test(ref)) {
      if (!within(ref, fhirBaseUrl)) continue;
      ref = ref.slice(fhirBaseUrl.length + 1);
    }
    const match = /^Patient\/([A-Za-z0-9\-.]{1,64})$/.exec(ref);
    if (match) ids.add(match[1]!);
  }
  return [...ids];
}

export async function runReviewList(options: JobOptions): Promise<ReviewList> {
  const now = options.now ?? Date.now;
  const started = now();
  const found = await Promise.all(populationCandidateSearches().map((s) => options.fhir.resources(s)));
  const candidates = patientIds(found.flat(), options.fhirBaseUrl);

  let failed = 0;
  const rows: { row: ReviewListRow; entry: NonNullable<ReturnType<typeof populationEntry>> }[] = [];
  await forEachLimited(candidates, options.concurrency, async (id) => {
    try {
      const result = await checkPatient(options.fhir, id, options.today);
      if (result) rows.push(result);
    } catch {
      failed++;
    }
  });

  return {
    generatedAt: new Date(now()).toISOString(),
    rulesVersion: RULES_VERSION,
    fhirServer: options.fhirBaseUrl,
    candidates: candidates.length,
    failed,
    durationMs: now() - started,
    rows: rows.sort((a, b) => comparePopulationEntries(a.entry, b.entry)).map((r) => r.row),
  };
}

async function checkPatient(fhir: FhirReader, id: string, today: string) {
  const encoded = encodeURIComponent(id);
  const [patients, observations, conditions, medicationRequests] = await Promise.all([
    fhir.resources(`Patient/${encoded}`),
    fhir.resources(labSearch(encoded)),
    fhir.resources(problemListSearch(encoded)),
    fhir.resources(activeMedicationSearch(encoded)),
  ]);
  const patient = patients.find((r): r is fhir4.Patient => r.resourceType === "Patient");
  if (!patient) throw new Error("No Patient");
  const facts = factsFromFhir({
    patient,
    observations: observations.filter((r): r is fhir4.Observation => r.resourceType === "Observation"),
    conditions: conditions.filter((r): r is fhir4.Condition => r.resourceType === "Condition"),
    medicationRequests: medicationRequests.filter((r): r is fhir4.MedicationRequest => r.resourceType === "MedicationRequest"),
  });
  const entry = populationEntry(facts, today);
  if (!entry) return undefined;
  const { assessment } = entry;
  const age = patient.birthDate ? ageOn(patient.birthDate, today) : undefined;
  const mrn = patient.identifier?.find((i) => i.type?.coding?.some((c) => c.code === "MR"))?.value;
  const row: ReviewListRow = {
    patientId: id,
    name: displayName(patient),
    ...(age !== undefined ? { age } : {}),
    ...(mrn ? { mrn } : {}),
    stage: assessment.stage ?? assessment.gfr,
    status: assessment.status,
    latestEgfr: { value: Math.round(assessment.latestEgfr.value), date: assessment.latestEgfr.date, calculated: assessment.latestEgfr.source === "calculated" },
    problemListGap: assessment.problemListGap,
    severity: entry.severity,
    medications: entry.flagged.map((r) => ({ name: r.medication.name, severity: r.severity, summary: r.findings[0]?.summary ?? "" })),
  };
  return { row, entry };
}

export function displayName(patient: fhir4.Patient): string {
  const name = patient.name?.find((n) => n.use === "official") ?? patient.name?.[0];
  if (!name) return "(no name)";
  if (name.text) return name.text;
  return [...(name.given ?? []), name.family].filter(Boolean).join(" ") || "(no name)";
}

async function forEachLimited<T>(items: readonly T[], limit: number, run: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await run(items[next++]!);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}
