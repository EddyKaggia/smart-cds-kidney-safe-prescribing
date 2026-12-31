/**
 * Everything that differs between EHRs and environments, in one place.
 */

/** Issued when the app is registered (Epic, Oracle Health); any value works with the SMART sandbox. */
export const CLIENT_ID = import.meta.env.VITE_SMART_CLIENT_ID ?? "kidney-dashboard";

/**
 * SMART v2 scopes, least privilege (ADR-004): read only, and only the resource types the app
 * uses: the patient, their results, problem list and prescriptions. `.rs` = read and search. An EHR launch receives the patient from the EHR (`launch`);
 * a standalone launch asks the user to pick one (`launch/patient`).
 */
const READ_SCOPES = ["patient/Patient.rs", "patient/Observation.rs", "patient/Condition.rs", "patient/MedicationRequest.rs"];
export const SCOPES = {
  ehrLaunch: ["launch", "openid", "fhirUser", ...READ_SCOPES].join(" "),
  standaloneLaunch: ["launch/patient", "openid", "fhirUser", ...READ_SCOPES].join(" "),
};

export interface FhirServerOption {
  id: string;
  name: string;
  description: string;
  url: string;
  /** "smart": full SMART App Launch. "open": no authorisation, for local development only. */
  auth: "smart" | "open";
}

export const FHIR_SERVERS: FhirServerOption[] = [
  {
    id: "smart-sandbox",
    name: "SMART Health IT sandbox",
    description: "Public test server with synthetic patients. You sign in and pick a patient, as with a real EHR.",
    url: "https://launch.smarthealthit.org/v/r4/fhir",
    auth: "smart",
  },
  {
    id: "local-launcher",
    name: "Local SMART launcher",
    description: "The SMART launcher from docker compose, in front of the local demo patients: sign-in and patient picker, as with an EHR.",
    url: import.meta.env.VITE_LOCAL_LAUNCHER_FHIR_URL ?? "http://localhost:9090/v/r4/fhir",
    auth: "smart",
  },
  {
    id: "local",
    name: "Local FHIR server (development)",
    description: "The HAPI server from docker compose with the curated kidney demo patients. No sign-in.",
    url: import.meta.env.VITE_LOCAL_FHIR_URL ?? "http://localhost:8090/fhir",
    auth: "open",
  },
];

/** Tag on the curated demo patients in fhir-data/, used to list them on the local server. */
export const DEMO_PATIENT_TAG = "https://github.com/EddyKaggia/smart-cds-kidney-safe-prescribing|kidney-demo";
