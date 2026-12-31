import { activeMedicationSearch, labSearch, problemListSearch, type FhirInputs } from "@kidney/rules";
import type { HookRequest } from "./cds-hooks";

/**
 * Prefetch templates: the EHR runs these searches and sends the results with the hook call, so
 * the service answers without calling back (CDS Hooks "prefetch"). The searches are the same ones
 * the app runs (rules/src/searches.ts).
 */
const PATIENT = "{{context.patientId}}";
export const PREFETCH = {
  patient: `Patient/${PATIENT}`,
  labs: labSearch(PATIENT),
  conditions: problemListSearch(PATIENT),
  medications: activeMedicationSearch(PATIENT),
} as const;

export type PrefetchKey = keyof typeof PREFETCH;

export class MissingDataError extends Error {}

export interface FetchOptions {
  fetch: typeof fetch;
  allowedFhirServers: readonly string[];
  timeoutMs: number;
}

const MAX_PAGES = 5;

/** The resources for each key: from the prefetch where the EHR sent it, otherwise from its FHIR server. */
export async function loadInputs(request: HookRequest, keys: readonly PrefetchKey[], options: FetchOptions): Promise<FhirInputs> {
  const found = await Promise.all(
    keys.map(async (key) => {
      const prefetched = request.prefetch?.[key];
      const resources = prefetched ? resourcesIn(prefetched) : await fetchFromServer(request, key, options);
      return [key, resources] as const;
    }),
  );
  const of = Object.fromEntries(found) as Partial<Record<PrefetchKey, fhir4.Resource[]>>;
  const patient = (of.patient ?? []).find((r): r is fhir4.Patient => r.resourceType === "Patient");
  if (!patient) throw new MissingDataError("No Patient in the prefetch or from the FHIR server");
  return {
    patient,
    observations: (of.labs ?? []).filter((r): r is fhir4.Observation => r.resourceType === "Observation"),
    conditions: (of.conditions ?? []).filter((r): r is fhir4.Condition => r.resourceType === "Condition"),
    medicationRequests: (of.medications ?? []).filter((r): r is fhir4.MedicationRequest => r.resourceType === "MedicationRequest"),
  };
}

/** A prefetch value is a resource, or a Bundle of search results. */
export function resourcesIn(value: fhir4.Resource): fhir4.Resource[] {
  if (value.resourceType !== "Bundle") return [value];
  return ((value as fhir4.Bundle).entry ?? []).map((e) => e.resource).filter((r): r is fhir4.Resource => Boolean(r));
}

export function fillTemplate(template: string, request: HookRequest): string {
  return template.replaceAll(PATIENT, encodeURIComponent(request.context.patientId));
}

/** `url` is `base` or below it ("http://fhir/r4" is within "http://fhir", "http://fhir.evil" is not). */
function within(url: string, base: string): boolean {
  return url === base || url.startsWith(`${base}/`) || url.startsWith(`${base}?`);
}

async function fetchFromServer(request: HookRequest, key: PrefetchKey, options: FetchOptions): Promise<fhir4.Resource[]> {
  const server = request.fhirServer?.replace(/\/$/, "");
  if (!server) throw new MissingDataError(`No prefetch for "${key}" and no fhirServer to fetch it from`);
  if (!options.allowedFhirServers.some((allowed) => within(server, allowed.replace(/\/$/, "")))) {
    throw new MissingDataError(`No prefetch for "${key}", and the FHIR server is not on the allowed list`);
  }
  const headers: Record<string, string> = { Accept: "application/fhir+json" };
  if (request.fhirAuthorization?.access_token) headers.Authorization = `Bearer ${request.fhirAuthorization.access_token}`;

  const resources: fhir4.Resource[] = [];
  let url: string | undefined = `${server}/${fillTemplate(PREFETCH[key], request)}`;
  for (let page = 0; url && page < MAX_PAGES; page++) {
    const response = await options.fetch(url, { headers, signal: AbortSignal.timeout(options.timeoutMs) });
    if (!response.ok) throw new Error(`FHIR server answered ${response.status} for "${key}"`);
    const body = (await response.json()) as fhir4.Resource;
    resources.push(...resourcesIn(body));
    const next: string | undefined = body.resourceType === "Bundle" ? (body as fhir4.Bundle).link?.find((l) => l.relation === "next")?.url : undefined;
    // Follow paging only on the same server: a next link elsewhere would carry the token there.
    url = next && within(next, server) ? next : undefined;
  }
  return resources;
}
