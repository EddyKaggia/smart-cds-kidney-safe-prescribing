import type { fhirclient } from "fhirclient/types";
import { CLIENT_ID, SCOPES, type FhirServerOption } from "../config";

/** The app's redirect URL: index.html next to launch.html, wherever the app is hosted. */
export function redirectUri(launchPage: string): string {
  return new URL("./index.html", launchPage).href;
}

/**
 * EHR launch: the EHR opens the launch URL with `iss` (its FHIR server) and `launch` (an opaque
 * context handle). Returns null when the page was opened directly, i.e. a standalone launch.
 */
export function ehrLaunchParams(launchPage: string): fhirclient.AuthorizeParams | null {
  const params = new URL(launchPage).searchParams;
  const iss = params.get("iss");
  const launch = params.get("launch");
  if (!iss || !launch) return null;
  return {
    iss,
    launch,
    clientId: CLIENT_ID,
    scope: SCOPES.ehrLaunch,
    redirectUri: redirectUri(launchPage),
    pkceMode: "required",
  };
}

/** Standalone launch: the user chose the FHIR server, and for an open server, the patient. */
export function standaloneLaunchParams(
  launchPage: string,
  server: FhirServerOption,
  patientId?: string,
): fhirclient.AuthorizeParams {
  if (server.auth === "open") {
    // No authorisation server: fhirclient skips OAuth and talks to the FHIR server directly.
    if (!patientId) throw new Error("Choose a patient");
    return { fhirServiceUrl: server.url, patientId, redirectUri: redirectUri(launchPage) };
  }
  return {
    iss: server.url,
    clientId: CLIENT_ID,
    scope: SCOPES.standaloneLaunch,
    redirectUri: redirectUri(launchPage),
    // The authorisation code is bound to this browser tab: an intercepted code is useless.
    pkceMode: "required",
  };
}
