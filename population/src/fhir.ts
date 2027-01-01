import type { BackendServicesClient } from "./backend-auth";

/** Reads from one FHIR server with the job's access token. */
export interface FhirReaderOptions {
  baseUrl: string;
  auth: BackendServicesClient;
  fetch: typeof fetch;
  timeoutMs: number;
  /** Stop following `next` links after this many pages. */
  maxPages?: number;
}

export class FhirReader {
  constructor(private readonly options: FhirReaderOptions) {}

  /** GET a path below the base URL (e.g. "Patient/123" or a search), following paging for a Bundle. */
  async resources(path: string): Promise<fhir4.Resource[]> {
    const { baseUrl, maxPages = 20 } = this.options;
    const found: fhir4.Resource[] = [];
    let url: string | undefined = `${baseUrl}/${path}`;
    for (let page = 0; url && page < maxPages; page++) {
      const body = await this.get(url);
      if (body.resourceType !== "Bundle") return [body];
      const bundle = body as fhir4.Bundle;
      found.push(...(bundle.entry ?? []).map((e) => e.resource).filter((r): r is fhir4.Resource => Boolean(r)));
      const next = bundle.link?.find((l) => l.relation === "next")?.url;
      // Paging links must stay on this server, so the token is never sent anywhere else.
      url = next && within(next, baseUrl) ? next : undefined;
    }
    return found;
  }

  private async get(url: string, retried = false): Promise<fhir4.Resource> {
    const token = await this.options.auth.accessToken();
    const response = await this.options.fetch(url, {
      headers: { Accept: "application/fhir+json", Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(this.options.timeoutMs),
    });
    if (response.status === 401 && !retried) {
      // Revoked or expired early: one new token, then give up.
      this.options.auth.invalidate();
      return this.get(url, true);
    }
    if (!response.ok) throw new Error(`FHIR server answered ${response.status}`);
    return (await response.json()) as fhir4.Resource;
  }
}

/** `url` is `base` or below it ("http://fhir/r4" is within "http://fhir", "http://fhir.evil" is not). */
export function within(url: string, base: string): boolean {
  return url === base || url.startsWith(`${base}/`) || url.startsWith(`${base}?`);
}
