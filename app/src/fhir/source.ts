import type Client from "fhirclient/Client";

/**
 * What the app needs from a FHIR server, and nothing more. Components depend on this, not on
 * fhirclient, so they can be tested with plain objects.
 */
export interface FhirSource {
  /** The FHIR server's base URL, shown to the user. */
  serverUrl: string;
  patientId: string;
  /** Reads one resource, e.g. "Patient/123". */
  read<T extends fhir4.Resource>(reference: string): Promise<T>;
  /** Runs a search and returns the matching resources from every page. */
  search<T extends fhir4.Resource>(query: string): Promise<T[]>;
}

/** Pages are followed up to this many: enough for years of labs, bounded for safety. */
export const MAX_PAGES = 20;

export function fromSmartClient(client: Client): FhirSource {
  const patientId = client.getPatientId();
  if (!patientId) {
    throw new Error("The EHR did not provide a patient. Open the app from a patient's chart.");
  }
  return {
    serverUrl: client.state.serverUrl,
    patientId,
    read: (reference) => client.request(reference),
    async search<T extends fhir4.Resource>(query: string) {
      // flat: resources from all pages in one array; pageLimit bounds the number of pages.
      const result = await client.request<T[] | T[][]>(query, { pageLimit: MAX_PAGES, flat: true });
      return (result as T[]).filter(Boolean);
    },
  };
}
