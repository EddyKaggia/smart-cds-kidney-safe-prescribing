import { launcherRegistrationUrl } from "./launcher";

/** Everything that differs between environments, read once from the environment. */
export interface Config {
  port: number;
  host: string;
  /** The FHIR server to read, as registered with its authorisation server. */
  fhirBaseUrl: string;
  /** The client ID issued when this job was registered (Backend Services, asymmetric keys). */
  clientId: string;
  /** System scopes: read only, and only what the rules need. */
  scopes: string;
  /** A private JWK (JSON) file from `npm run keygen`. Without it, see devGenerateKey. */
  privateKeyFile?: string;
  /** Generate a throwaway key at startup. Local development only: the key changes on every restart. */
  devGenerateKey: boolean;
  /** Run the job every this many minutes (0: only at startup and on request). */
  refreshMinutes: number;
  /** Run once at startup. Off when something else decides when to run (the Inferno tests). */
  runOnStart: boolean;
  fhirTimeoutMs: number;
  /** Patients checked at once: a real EHR limits request rates. */
  concurrency: number;
  corsOrigins: string[] | "*";
}

export const DEFAULT_SCOPES = ["Patient", "Observation", "Condition", "MedicationRequest"].map((r) => `system/${r}.rs`).join(" ");

const list = (value: string | undefined) => (value ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? 8092);
  const clientId = env.POP_CLIENT_ID ?? "kidney-population";
  // Local development: the SMART launcher has no registration screen for Backend Services. The
  // registration (client ID and JWKS URL) goes in its URL instead (see launcher.ts).
  const fhirBaseUrl = env.POP_FHIR_BASE_URL
    ?? (env.POP_SMART_LAUNCHER_URL && launcherRegistrationUrl(env.POP_SMART_LAUNCHER_URL, clientId, env.POP_JWKS_URL ?? `http://localhost:${port}/.well-known/jwks.json`));
  if (!fhirBaseUrl) throw new Error("Set POP_FHIR_BASE_URL (or POP_SMART_LAUNCHER_URL for the local SMART launcher)");
  const origins = list(env.POP_CORS_ORIGINS);
  return {
    port,
    host: env.HOST ?? "0.0.0.0",
    fhirBaseUrl: fhirBaseUrl.replace(/\/+$/, ""),
    clientId,
    scopes: env.POP_SCOPES ?? DEFAULT_SCOPES,
    ...(env.POP_PRIVATE_KEY_FILE ? { privateKeyFile: env.POP_PRIVATE_KEY_FILE } : {}),
    devGenerateKey: env.POP_DEV_GENERATE_KEY === "true",
    refreshMinutes: Number(env.POP_REFRESH_MINUTES ?? 0),
    runOnStart: env.POP_RUN_ON_START !== "false",
    fhirTimeoutMs: Number(env.POP_FHIR_TIMEOUT_MS ?? 10000),
    concurrency: Math.max(1, Number(env.POP_CONCURRENCY ?? 4)),
    corsOrigins: origins.length === 0 ? [] : origins.includes("*") ? "*" : origins,
  };
}
