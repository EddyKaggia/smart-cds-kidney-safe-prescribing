import type { ScopeVersion } from "../config";

/**
 * Least-privilege scopes (ADR-004): read only, and only the four resource types the app uses.
 * The syntax differs by vendor: Oracle Health's provider sandbox lists `patient/Observation.read`
 * (v1) and `.crus` (v2), not `.rs`; Epic lists no resource scopes at all. So the app reads the
 * server's SMART configuration and picks the syntax it lists for every resource.
 */
export const RESOURCES = ["Patient", "Observation", "Condition", "MedicationRequest"] as const;

export function resourceScopes(version: ScopeVersion): string[] {
  return RESOURCES.map((r) => `patient/${r}.${version === "v2" ? "rs" : "read"}`);
}

/** v2 if the server lists `.rs` for every resource, v1 if it lists `.read` for every one, otherwise the preference. */
export function chooseScopeVersion(supported: readonly string[] | undefined, preferred: ScopeVersion): ScopeVersion {
  if (!supported) return preferred;
  const listsAll = (suffix: string) => RESOURCES.every((r) => supported.includes(`patient/${r}.${suffix}`));
  if (listsAll("rs")) return "v2";
  if (listsAll("read")) return "v1";
  return preferred;
}

/** An EHR launch gets its patient from the EHR (`launch`); a standalone launch asks for one (`launch/patient`). */
export function launchScopes(kind: "ehr" | "standalone", version: ScopeVersion): string {
  return [kind === "ehr" ? "launch" : "launch/patient", "openid", "fhirUser", ...resourceScopes(version)].join(" ");
}

export type DiscoverScopes = (fhirBaseUrl: string) => Promise<string[] | undefined>;

/** `scopes_supported` from the server's `.well-known/smart-configuration`, or undefined if it cannot be read. */
export const discoverScopes: DiscoverScopes = async (fhirBaseUrl) => {
  try {
    const response = await fetch(`${fhirBaseUrl.replace(/\/+$/, "")}/.well-known/smart-configuration`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return undefined;
    const config = (await response.json()) as { scopes_supported?: unknown };
    return Array.isArray(config.scopes_supported) ? config.scopes_supported.filter((s): s is string => typeof s === "string") : undefined;
  } catch {
    return undefined;
  }
};
