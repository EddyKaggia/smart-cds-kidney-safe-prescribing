/**
 * Everything that differs between EHRs and environments, in one place. Vendor details come from
 * each sandbox's published SMART configuration; see docs/vendor-notes.md.
 */

/** A set but empty build variable (e.g. an unset GitHub Actions variable) counts as not set. */
const env = (value: string | undefined) => (value ? value : undefined);

/** Used for any server without its own registration. Any value works with the SMART sandboxes. */
export const DEFAULT_CLIENT_ID = env(import.meta.env.VITE_SMART_CLIENT_ID) ?? "kidney-dashboard";

/**
 * SMART scope syntax. v2: `patient/Observation.rs` (read and search). v1: `patient/Observation.read`.
 * Vendors differ in which they accept, so at launch the app reads the server's SMART
 * configuration and uses the syntax it lists (smart/scopes.ts). This is the choice when it lists neither.
 */
export type ScopeVersion = "v1" | "v2";

export interface FhirServerOption {
  id: string;
  name: string;
  description: string;
  url: string;
  /** "smart": full SMART App Launch. "open": no authorisation, for local development only. */
  auth: "smart" | "open";
  /** Issued when the app is registered with this EHR. Vendor sandboxes are offered only once it is set. */
  clientId?: string | undefined;
  /** Needs its own registration (a vendor sandbox) rather than accepting any client ID. */
  requiresRegistration?: boolean;
  /** Scope syntax when the server's SMART configuration does not say. Default v2. */
  scopeVersion?: ScopeVersion;
  /** Where a standalone launch starts, if not at `url` (which EHR launches name as their `iss`). */
  standaloneUrl?: string;
}

/**
 * The SMART launcher (smart-launcher-v2, at launch.smarthealthit.org and in docker compose) reads
 * its launch options from the launch handle in an EHR launch, and from a `sim` segment in the FHIR
 * URL otherwise. A standalone launch without that segment is refused ("Invalid launch options").
 * These options ask for a provider standalone launch, with the launcher's own sign-in and patient
 * picker, for a public client with PKCE.
 */
export function smartLauncherStandaloneUrl(fhirUrl: string): string {
  const options = [2, "", "", "", 0, 0, 0, "", "", "", "", "", "", "", 0, 1, ""];
  const sim = btoa(JSON.stringify(options)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return fhirUrl.replace(/\/fhir\/?$/, `/sim/${sim}/fhir`);
}

const scopeVersion = (value: string | undefined): ScopeVersion | undefined => (value === "v1" || value === "v2" ? value : undefined);

const LOCAL_LAUNCHER = env(import.meta.env.VITE_LOCAL_LAUNCHER_FHIR_URL) ?? "http://localhost:9090/v/r4/fhir";

export const FHIR_SERVERS: FhirServerOption[] = [
  {
    id: "smart-sandbox",
    name: "SMART Health IT sandbox",
    description: "Public test server with synthetic patients. You sign in and pick a patient, as with a real EHR.",
    url: "https://launch.smarthealthit.org/v/r4/fhir",
    standaloneUrl: smartLauncherStandaloneUrl("https://launch.smarthealthit.org/v/r4/fhir"),
    auth: "smart",
  },
  {
    // Its SMART configuration lists no resource scopes: they are set when the app is registered.
    id: "epic-sandbox",
    name: "Epic sandbox",
    description: "Epic's public developer sandbox (fhir.epic.com). You sign in as an Epic test user and pick a patient.",
    url: "https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4",
    auth: "smart",
    clientId: env(import.meta.env.VITE_EPIC_CLIENT_ID),
    requiresRegistration: true,
    scopeVersion: scopeVersion(import.meta.env.VITE_EPIC_SCOPE_VERSION) ?? "v1",
  },
  {
    // The provider tenant of Oracle Health's Millennium sandbox. It lists v1 `.read` scopes.
    id: "oracle-sandbox",
    name: "Oracle Health sandbox",
    description: "Oracle Health's Millennium developer sandbox (Code Console). You sign in as a sandbox provider.",
    url: "https://fhir-ehr-code.cerner.com/r4/ec2458f2-1e24-41c8-b71b-0e701af7583d",
    auth: "smart",
    clientId: env(import.meta.env.VITE_ORACLE_CLIENT_ID),
    requiresRegistration: true,
    scopeVersion: "v1",
  },
  {
    id: "local-launcher",
    name: "Local SMART launcher",
    description: "The SMART launcher from docker compose, in front of the local demo patients: sign-in and patient picker, as with an EHR.",
    url: LOCAL_LAUNCHER,
    standaloneUrl: smartLauncherStandaloneUrl(LOCAL_LAUNCHER),
    auth: "smart",
  },
  {
    id: "local",
    name: "Local FHIR server (development)",
    description: "The HAPI server from docker compose with the curated kidney demo patients. No sign-in.",
    url: env(import.meta.env.VITE_LOCAL_FHIR_URL) ?? "http://localhost:8090/fhir",
    auth: "open",
  },
];

const isLocal = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(url);

/**
 * The choices on the standalone launch page: vendor sandboxes only once the app is registered
 * with them, and local servers only when the app itself runs locally (a hosted copy cannot
 * reach the docker compose stack on your machine).
 */
export function standaloneServers(appUrl: string, servers: FhirServerOption[] = FHIR_SERVERS): FhirServerOption[] {
  return servers.filter((s) => (!s.requiresRegistration || Boolean(s.clientId)) && (!isLocal(s.url) || isLocal(appUrl)));
}

const normalise = (url: string) => url.replace(/\/+$/, "").toLowerCase();

/** The known server an EHR launch's `iss` belongs to, if any. */
export function serverForIss(iss: string, servers: FhirServerOption[] = FHIR_SERVERS): FhirServerOption | undefined {
  return servers.find((s) => normalise(s.url) === normalise(iss));
}

export function clientIdFor(server: FhirServerOption | undefined): string {
  return server?.clientId ?? DEFAULT_CLIENT_ID;
}

/** The population service (SMART Backend Services), whose review list population.html shows. */
export const POPULATION_API_URL = env(import.meta.env.VITE_POPULATION_API_URL) ?? "http://localhost:8092";

/** Tag on the curated demo patients in fhir-data/, used to list them on the local server. */
export const DEMO_PATIENT_TAG = "https://github.com/EddyKaggia/smart-cds-kidney-safe-prescribing|kidney-demo";
