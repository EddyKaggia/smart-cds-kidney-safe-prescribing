import type { fhirclient } from "fhirclient/types";
import { clientIdFor, serverForIss, type FhirServerOption } from "../config";
import { chooseScopeVersion, discoverScopes as defaultDiscover, launchScopes, type DiscoverScopes } from "./scopes";

/** The app's redirect URL: index.html next to launch.html, wherever the app is hosted. */
export function redirectUri(launchPage: string): string {
  return new URL("./index.html", launchPage).href;
}

/**
 * EHR launch: the EHR opens the launch URL with `iss` (its FHIR server) and `launch` (an opaque
 * context handle). Returns null when the page was opened directly, i.e. a standalone launch.
 */
export function ehrLaunchContext(launchPage: string): { iss: string; launch: string } | null {
  const params = new URL(launchPage).searchParams;
  const iss = params.get("iss");
  const launch = params.get("launch");
  return iss && launch ? { iss, launch } : null;
}

/** The authorisation request for an EHR launch: the client ID registered with that EHR, in the scope syntax it lists. */
export async function ehrLaunchParams(launchPage: string, discover: DiscoverScopes = defaultDiscover): Promise<fhirclient.AuthorizeParams | null> {
  const context = ehrLaunchContext(launchPage);
  if (!context) return null;
  const server = serverForIss(context.iss);
  const version = chooseScopeVersion(await discover(context.iss), server?.scopeVersion ?? "v2");
  return {
    iss: context.iss,
    launch: context.launch,
    clientId: clientIdFor(server),
    scope: launchScopes("ehr", version),
    redirectUri: redirectUri(launchPage),
    pkceMode: "required",
  };
}

/** Standalone launch: the user chose the FHIR server, and for an open server, the patient. */
export async function standaloneLaunchParams(
  launchPage: string,
  server: FhirServerOption,
  patientId?: string,
  discover: DiscoverScopes = defaultDiscover,
): Promise<fhirclient.AuthorizeParams> {
  if (server.auth === "open") {
    // No authorisation server: fhirclient skips OAuth and talks to the FHIR server directly.
    if (!patientId) throw new Error("Choose a patient");
    return { fhirServiceUrl: server.url, patientId, redirectUri: redirectUri(launchPage) };
  }
  const iss = server.standaloneUrl ?? server.url;
  const version = chooseScopeVersion(await discover(iss), server.scopeVersion ?? "v2");
  return {
    iss,
    clientId: clientIdFor(server),
    scope: launchScopes("standalone", version),
    redirectUri: redirectUri(launchPage),
    // The authorisation code is bound to this browser tab: an intercepted code is useless.
    pkceMode: "required",
  };
}
