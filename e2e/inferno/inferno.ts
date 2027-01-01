/**
 * A small client for Inferno's REST API (the same calls as its `inferno session` CLI), for
 * tests that wait for a client under test to act.
 */
import { readFileSync } from "node:fs";

export const INFERNO = process.env.INFERNO_URL ?? "http://localhost:4567";
export const CLIENT_SUITE = "smart_client_stu2_2";

export const CLIENT_TYPES = {
  publicAppLaunch: "SMART,authorization_code,public",
  backendServices: "SMART,client_credentials,confidential_asymmetric",
} as const;

export interface Input { name: string; value: string }
interface TestResult {
  test_id?: string;
  test_group_id?: string;
  result: string;
  result_message?: string;
  outputs?: { name: string; value: string }[];
  messages?: { type: string; message: string }[];
  requests?: { verb: string; url: string; status: number }[];
}

async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${INFERNO}/api/${path}`, body === undefined ? {} : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Inferno ${path}: HTTP ${response.status} ${text.slice(0, 300)}`);
  return JSON.parse(text) as T;
}

async function until<T>(what: string, check: () => Promise<T | undefined>, timeoutMs = 120_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 1000));
  }
}

/** One run of the client suite for one client type. */
export class ClientSuiteRun {
  private constructor(readonly sessionId: string, private readonly runId: string) {}

  static async start(clientType: string, inputs: Input[]): Promise<ClientSuiteRun> {
    const session = await api<{ id: string }>("test_sessions", {
      test_suite_id: CLIENT_SUITE,
      suite_options: [{ id: "client_type", value: clientType }],
    });
    const run = await api<{ id: string }>("test_runs", { test_session_id: session.id, test_suite_id: CLIENT_SUITE, inputs });
    return new ClientSuiteRun(session.id, run.id);
  }

  private status() {
    return api<{ status: string }>(`test_sessions/${this.sessionId}/last_test_run`);
  }

  /** Wait until Inferno waits for the client; returns the waiting test's outputs. */
  async waitingForClient(): Promise<Record<string, string>> {
    const waiting = await until("Inferno to wait for the client", async () => {
      const { status } = await this.status();
      if (status === "done") throw new Error("Inferno finished without waiting for the client: check the inputs");
      if (status !== "waiting") return undefined;
      const results = await api<TestResult[]>(`test_runs/${this.runId}/results`);
      return results.find((r) => r.result === "wait");
    });
    return Object.fromEntries((waiting.outputs ?? []).map((o) => [o.name, o.value]));
  }

  /** Tell Inferno the client is done (its "continue" link), and wait for the verification tests. */
  async finish(continuationUrl: string): Promise<TestResult[]> {
    // Inferno answers with a redirect to its session page, which is not needed.
    await fetch(continuationUrl, { redirect: "manual" });
    await until("Inferno to finish", async () => ((await this.status()).status === "done" ? true : undefined));
    const results = await api<TestResult[]>(`test_sessions/${this.sessionId}/results`);
    return results.filter((r) => r.test_id);
  }
}

/** One line per test, with Inferno's warnings and errors, for the test log. */
export function describe(results: TestResult[]): string {
  return results.map((r) => {
    const lines = [`${r.result.toUpperCase().padEnd(5)} ${r.test_id!.split("-").pop()}${r.result_message ? `: ${r.result_message.split("\n")[0]}` : ""}`];
    for (const m of r.messages ?? []) if (m.type !== "info") lines.push(`      ${m.type}: ${m.message.split("\n")[0]}`);
    return lines.join("\n");
  }).join("\n");
}

export function requestsOf(results: TestResult[], testIdEnd: string) {
  return results.find((r) => r.test_id!.endsWith(testIdEnd))?.requests ?? [];
}

/**
 * What Inferno's mock EHR serves: a read by ID from `fhir_read_resources_bundle`, and the same
 * `echoed_fhir_response` for every search. Built from the curated demo patient Mr. Mensah.
 */
export function mensahData(): { readBundle: string; searchBundle: string } {
  const bundle = JSON.parse(readFileSync(new URL("../../fhir-data/patients/kidney-mensah.json", import.meta.url), "utf8")) as fhir4Bundle;
  const practitioners = JSON.parse(readFileSync(new URL("../../fhir-data/patients/practitioners.json", import.meta.url), "utf8")) as fhir4Bundle;
  const all = [...bundle.entry, ...practitioners.entry].map((e) => e.resource);
  const readable = all.filter((r) => r.resourceType === "Patient" || r.resourceType === "Practitioner");
  const searchable = all.filter((r) => ["Observation", "Condition", "MedicationRequest"].includes(r.resourceType));
  return {
    readBundle: JSON.stringify({ resourceType: "Bundle", type: "collection", entry: readable.map((resource) => ({ resource })) }),
    searchBundle: JSON.stringify({ resourceType: "Bundle", type: "searchset", total: searchable.length, entry: searchable.map((resource) => ({ resource })) }),
  };
}
type fhir4Bundle = { entry: { resource: { resourceType: string; id: string } }[] };
