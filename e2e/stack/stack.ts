import type { Page } from "@playwright/test";

/** The local Docker stack (docker-compose.yml). */
export const LAUNCHER = process.env.LAUNCHER_URL ?? "http://localhost:9090";
export const CDS = process.env.CDS_URL ?? "http://localhost:8091";
/** The FHIR server as the CDS service reaches it, inside the compose network (CDS_ALLOWED_FHIR_SERVERS). */
export const FHIR_FOR_CDS = process.env.FHIR_FOR_CDS ?? "http://fhir:8080/fhir";

/**
 * An EHR launch from the local SMART launcher, as its launch page builds one with "skip login"
 * and "skip authorisation" ticked: the launch handle encodes the patient, the practitioner and
 * the encounter (smart-launcher-v2, src/isomorphic/codec.ts: launch type 0 is "provider-ehr",
 * client type 0 "public", PKCE 1 "auto"). A specific encounter, because the launcher's automatic
 * choice fails against this server (fhir-data/README.md).
 */
export function ehrLaunchUrl(appUrl: string, patient: string, encounter: string, practitioner = "kidney-dr-brooks"): string {
  const options = [0, patient, practitioner, encounter, 1, 1, 0, "", "", "", "", "", "", "", 0, 1, ""];
  const launch = Buffer.from(JSON.stringify(options)).toString("base64url");
  const url = new URL("/launch.html", appUrl);
  url.searchParams.set("iss", `${LAUNCHER}/v/r4/fhir`);
  url.searchParams.set("launch", launch);
  return url.href;
}

/** Open a demo patient on the local FHIR server without sign-in (the development launch). */
export async function openDemoPatient(page: Page, patientId: string): Promise<void> {
  await page.goto("/launch.html");
  await page.getByRole("radio", { name: /Local FHIR server/ }).check();
  await page.getByRole("combobox", { name: "Patient" }).selectOption(patientId);
  await page.getByRole("button", { name: "Launch" }).click();
  await page.getByRole("heading", { level: 1 }).waitFor();
}
