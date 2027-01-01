/**
 * The population service's API (population/src/app.ts). The service holds the Backend Services
 * key and reads the EHR; this page only shows its latest result.
 */
export interface ReviewListRow {
  patientId: string;
  name: string;
  age?: number;
  mrn?: string;
  stage: string;
  status: string;
  latestEgfr: { value: number; date: string; calculated: boolean };
  problemListGap: boolean;
  severity: "critical" | "warning";
  medications: { name: string; severity: string; summary: string }[];
}

export interface ReviewList {
  generatedAt: string;
  rulesVersion: string;
  fhirServer: string;
  candidates: number;
  failed: number;
  durationMs: number;
  rows: ReviewListRow[];
}

export interface ReviewListResponse {
  status: { state: "idle" | "running"; lastError?: string; lastRun?: string };
  list: ReviewList | null;
}

export interface PopulationApi {
  url: string;
  get(): Promise<ReviewListResponse>;
  run(): Promise<void>;
}

export function populationApi(url: string): PopulationApi {
  const base = url.replace(/\/+$/, "");
  return {
    url: base,
    async get() {
      const response = await fetch(`${base}/api/review-list`, { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await response.json()) as ReviewListResponse;
    },
    async run() {
      const response = await fetch(`${base}/api/review-list/run`, { method: "POST" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    },
  };
}
