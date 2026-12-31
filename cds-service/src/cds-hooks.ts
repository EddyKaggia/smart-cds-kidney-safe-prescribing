/**
 * CDS Hooks 2.0 types (https://cds-hooks.hl7.org/2.0/), only the parts this service uses.
 */

export interface HookRequest {
  hook: string;
  hookInstance: string;
  fhirServer?: string;
  fhirAuthorization?: { access_token: string; token_type: string; expires_in?: number; scope?: string; subject?: string };
  context: {
    userId?: string;
    patientId: string;
    encounterId?: string;
    /** order-sign: the orders about to be signed. */
    draftOrders?: fhir4.Bundle;
  };
  prefetch?: Record<string, fhir4.Resource | null | undefined>;
}

export interface Coding {
  system: string;
  code: string;
  display?: string;
}

export interface Action {
  type: "create" | "update" | "delete";
  description: string;
  resource?: fhir4.Resource;
  /** For delete: relative references, e.g. ["MedicationRequest/123"]. */
  resourceId?: string[];
}

export interface Suggestion {
  label: string;
  uuid: string;
  isRecommended?: boolean;
  actions: Action[];
}

export interface Link {
  label: string;
  url: string;
  type: "absolute" | "smart";
  appContext?: string;
}

export interface Card {
  uuid: string;
  /** At most 140 characters. */
  summary: string;
  /** Markdown. */
  detail?: string;
  indicator: "info" | "warning" | "critical";
  source: { label: string; url?: string; topic?: Coding };
  suggestions?: Suggestion[];
  selectionBehavior?: "at-most-one" | "any";
  overrideReasons?: Coding[];
  links?: Link[];
}

export interface ServiceDefinition {
  hook: string;
  id: string;
  title: string;
  description: string;
  prefetch: Record<string, string>;
  usageRequirements?: string;
}

export interface FeedbackRequest {
  feedback: {
    card: string;
    outcome: "accepted" | "overridden";
    acceptedSuggestions?: { id: string }[];
    overrideReason?: { reason?: Coding; userComment?: string };
    outcomeTimestamp: string;
  }[];
}
