import { readFileSync } from "node:fs";
import type { HookRequest } from "./cds-hooks";
import type { Config } from "./config";

export const RXNORM = "http://www.nlm.nih.gov/research/umls/rxnorm";

export function testConfig(overrides: Partial<Config> = {}): Config {
  return {
    port: 0,
    host: "127.0.0.1",
    publicUrl: "https://cds.test",
    appLaunchUrl: "https://app.test/launch",
    trustedIssuers: {},
    allowUnauthenticated: true,
    allowedFhirServers: [],
    fhirTimeoutMs: 500,
    hookBudgetMs: 1000,
    corsOrigins: "*",
    ...overrides,
  };
}

function searchset(resources: fhir4.Resource[]): fhir4.Bundle {
  return { resourceType: "Bundle", type: "searchset", entry: resources.map((resource) => ({ resource })) };
}

/** A demo patient from fhir-data/, as an EHR would prefetch it. */
export function demoPrefetch(name: string): { patientId: string; prefetch: NonNullable<HookRequest["prefetch"]> } {
  const bundle = JSON.parse(readFileSync(new URL(`../../fhir-data/patients/kidney-${name}.json`, import.meta.url), "utf8")) as fhir4.Bundle;
  const resources = (bundle.entry ?? []).map((e) => e.resource!);
  const of = (type: string) => resources.filter((r) => r.resourceType === type);
  return {
    patientId: `kidney-${name}`,
    prefetch: {
      patient: of("Patient")[0]!,
      labs: searchset(of("Observation")),
      conditions: searchset(of("Condition")),
      medications: searchset(of("MedicationRequest").filter((m) => (m as fhir4.MedicationRequest).status === "active")),
    },
  };
}

export function draft(id: string, rxnorm: string, text: string): fhir4.MedicationRequest {
  return {
    resourceType: "MedicationRequest",
    id,
    status: "draft",
    intent: "order",
    subject: { reference: "Patient/x" },
    medicationCodeableConcept: { coding: [{ system: RXNORM, code: rxnorm }], text },
  };
}

export function orderSign(name: string, ...drafts: fhir4.MedicationRequest[]): HookRequest {
  const { patientId, prefetch } = demoPrefetch(name);
  return {
    hook: "order-sign",
    hookInstance: "hook-1",
    context: {
      userId: "Practitioner/kidney-dr-brooks",
      patientId,
      draftOrders: { resourceType: "Bundle", type: "collection", entry: drafts.map((resource) => ({ resource })) },
    },
    prefetch,
  };
}

export function patientView(name: string): HookRequest {
  const { patientId, prefetch } = demoPrefetch(name);
  return { hook: "patient-view", hookInstance: "hook-2", context: { userId: "Practitioner/kidney-dr-brooks", patientId }, prefetch };
}

/** Sequential ids, so tests can name the cards and suggestions. */
export function sequentialIds(): () => string {
  let n = 0;
  return () => `id-${++n}`;
}
