/** Everything that differs between environments, read once from the environment. */
export interface Config {
  port: number;
  host: string;
  /** The base URL EHRs use to call this service. A client's JWT `aud` must be one of its service URLs. */
  publicUrl: string;
  /** The Kidney Dashboard's SMART launch URL, linked from every card. */
  appLaunchUrl: string;
  /** EHRs whose JWTs are trusted: issuer → JWKS URL. */
  trustedIssuers: Record<string, string>;
  /** Accept calls with no JWT. Local development and the public CDS Hooks Sandbox only. */
  allowUnauthenticated: boolean;
  /**
   * FHIR servers this service may call itself when the EHR did not prefetch the data. Fetching
   * whatever `fhirServer` a request names would let any caller make this service send requests
   * on its behalf, so only these are used (prefix match).
   */
  allowedFhirServers: string[];
  /** Time limit for one FHIR request. */
  fhirTimeoutMs: number;
  /** Time limit for a whole hook call. Past it the service answers with no cards (fails open). */
  hookBudgetMs: number;
  corsOrigins: string[] | "*";
}

const list = (value: string | undefined) => (value ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? 8091);
  const trusted = env.CDS_TRUSTED_ISSUERS ? (JSON.parse(env.CDS_TRUSTED_ISSUERS) as Record<string, string>) : {};
  const origins = list(env.CDS_CORS_ORIGINS);
  return {
    port,
    host: env.HOST ?? "0.0.0.0",
    publicUrl: (env.CDS_PUBLIC_URL ?? `http://localhost:${port}`).replace(/\/$/, ""),
    appLaunchUrl: env.CDS_APP_LAUNCH_URL ?? "http://localhost:5173/launch",
    trustedIssuers: trusted,
    allowUnauthenticated: env.CDS_ALLOW_UNAUTHENTICATED === "true",
    allowedFhirServers: list(env.CDS_ALLOWED_FHIR_SERVERS),
    fhirTimeoutMs: Number(env.CDS_FHIR_TIMEOUT_MS ?? 2000),
    hookBudgetMs: Number(env.CDS_HOOK_BUDGET_MS ?? 3000),
    corsOrigins: origins.length === 0 || origins.includes("*") ? "*" : origins,
  };
}
