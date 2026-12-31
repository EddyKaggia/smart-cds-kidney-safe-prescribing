import { FHIR_SERVERS, SCOPES } from "../config";
import { ehrLaunchParams, redirectUri, standaloneLaunchParams } from "./launch";

const sandbox = FHIR_SERVERS.find((s) => s.auth === "smart")!;
const local = FHIR_SERVERS.find((s) => s.auth === "open")!;

describe("redirect URL", () => {
  it.each([
    ["http://localhost:5173/launch", "http://localhost:5173/index.html"],
    ["http://localhost:5173/launch.html?iss=x&launch=y", "http://localhost:5173/index.html"],
    ["https://eddykaggia.github.io/smart-cds-kidney-safe-prescribing/launch.html", "https://eddykaggia.github.io/smart-cds-kidney-safe-prescribing/index.html"],
  ])("from %s is %s", (launchPage, expected) => {
    expect(redirectUri(launchPage)).toBe(expected);
  });
});

describe("EHR launch", () => {
  it("passes the EHR's iss and launch handle on, with PKCE and the EHR-launch scopes", () => {
    const params = ehrLaunchParams("http://localhost:5173/launch?iss=https%3A%2F%2Fehr.example%2Ffhir&launch=abc123");

    expect(params).toMatchObject({
      iss: "https://ehr.example/fhir",
      launch: "abc123",
      scope: SCOPES.ehrLaunch,
      pkceMode: "required",
      redirectUri: "http://localhost:5173/index.html",
    });
  });

  it("is not an EHR launch without both iss and launch", () => {
    expect(ehrLaunchParams("http://localhost:5173/launch")).toBeNull();
    expect(ehrLaunchParams("http://localhost:5173/launch?iss=https://ehr.example/fhir")).toBeNull();
  });
});

describe("standalone launch", () => {
  it("asks a SMART server to let the user pick a patient", () => {
    const params = standaloneLaunchParams("http://localhost:5173/launch", sandbox);

    expect(params).toMatchObject({ iss: sandbox.url, scope: SCOPES.standaloneLaunch, pkceMode: "required" });
    expect(params.scope).toContain("launch/patient");
    expect(params.launch).toBeUndefined();
  });

  it("opens an open development server directly on the chosen patient", () => {
    expect(standaloneLaunchParams("http://localhost:5173/launch", local, "kidney-mensah")).toEqual({
      fhirServiceUrl: local.url,
      patientId: "kidney-mensah",
      redirectUri: "http://localhost:5173/index.html",
    });
  });

  it("needs a patient for an open server", () => {
    expect(() => standaloneLaunchParams("http://localhost:5173/launch", local)).toThrow("Choose a patient");
  });
});

describe("scopes", () => {
  it("are read-only and limited to what the app uses (least privilege)", () => {
    for (const scope of [SCOPES.ehrLaunch, SCOPES.standaloneLaunch]) {
      const resourceScopes = scope.split(" ").filter((s) => s.startsWith("patient/"));
      expect(resourceScopes).toEqual(["patient/Patient.rs", "patient/Observation.rs", "patient/Condition.rs", "patient/MedicationRequest.rs"]);
      expect(scope).not.toMatch(/\*|\.write|\.c\b|\.u\b|\.d\b/);
    }
  });
});
