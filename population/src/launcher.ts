/**
 * The SMART launcher (smart-launcher-v2) registers a Backend Services client through its URL:
 * the launch options (client ID, JWKS URL, client type) are encoded in a `sim` path segment,
 * so the FHIR base URL itself is the registration. The launcher then verifies each client
 * assertion against the keys at that JWKS URL. Real EHRs register the same two things (client
 * ID and JWKS URL, or the public key) on a form instead.
 *
 * Array layout from the launcher's src/isomorphic/codec.ts: launch type 4 is "backend-service",
 * client type 3 is "backend-service", PKCE 1 is "auto".
 */
export function launcherRegistrationUrl(launcherUrl: string, clientId: string, jwksUrl: string, fhirRelease = "r4"): string {
  const options = [4, "", "", "", 0, 0, 0, "", "", clientId, "", "", jwksUrl, "", 3, 1, ""];
  const sim = Buffer.from(JSON.stringify(options)).toString("base64url");
  return `${launcherUrl.replace(/\/+$/, "")}/v/${fhirRelease}/sim/${sim}/fhir`;
}
