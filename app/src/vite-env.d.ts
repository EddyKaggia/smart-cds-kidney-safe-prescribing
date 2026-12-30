/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The client ID issued when the app is registered with an EHR. */
  readonly VITE_SMART_CLIENT_ID?: string;
  /** The local FHIR server for development (no sign-in). */
  readonly VITE_LOCAL_FHIR_URL?: string;
}
