/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The client ID for servers without their own registration (the SMART sandboxes accept any). */
  readonly VITE_SMART_CLIENT_ID?: string;
  /** The client ID from fhir.epic.com. The Epic sandbox is offered only when this is set. */
  readonly VITE_EPIC_CLIENT_ID?: string;
  /** "v1" or "v2": the scope syntax chosen when registering with Epic. Default v1. */
  readonly VITE_EPIC_SCOPE_VERSION?: string;
  /** The client ID from Oracle Health's Code Console. The Oracle sandbox is offered only when this is set. */
  readonly VITE_ORACLE_CLIENT_ID?: string;
  /** The local FHIR server for development (no sign-in). */
  readonly VITE_LOCAL_FHIR_URL?: string;
  /** The population service's base URL, for the review list page. */
  readonly VITE_POPULATION_API_URL?: string;
  /** The local SMART launcher's FHIR endpoint (a proxy to the local FHIR server). */
  readonly VITE_LOCAL_LAUNCHER_FHIR_URL?: string;
}
