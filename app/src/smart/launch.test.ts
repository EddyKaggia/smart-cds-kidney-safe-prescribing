import { FHIR_SERVERS } from "../config";
import { ehrLaunchContext, ehrLaunchParams, redirectUri, standaloneLaunchParams } from "./launch";

const server = (id: string) => FHIR_SERVERS.find((s) => s.id === id)!;
const sandbox = server("smart-sandbox");
const local = server("local");
const listsNothing = vi.fn().mockResolvedValue(undefined);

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
  it("passes the EHR's iss and launch handle on, with PKCE and the EHR-launch scopes", async () => {
    const params = await ehrLaunchParams("http://localhost:5173/launch?iss=https%3A%2F%2Fehr.example%2Ffhir&launch=abc123", listsNothing);

    expect(params).toMatchObject({
      iss: "https://ehr.example/fhir",
      launch: "abc123",
      clientId: "kidney-dashboard",
      scope: "launch openid fhirUser patient/Patient.rs patient/Observation.rs patient/Condition.rs patient/MedicationRequest.rs",
      pkceMode: "required",
      redirectUri: "http://localhost:5173/index.html",
    });
    expect(listsNothing).toHaveBeenCalledWith("https://ehr.example/fhir");
  });

  it("uses the scope syntax the EHR lists", async () => {
    const v1Only = vi.fn().mockResolvedValue(["launch", "patient/Patient.read", "patient/Observation.read", "patient/Condition.read", "patient/MedicationRequest.read", "patient/Observation.crus"]);
    const params = await ehrLaunchParams("http://localhost:5173/launch?iss=https://ehr.example/fhir&launch=abc", v1Only);
    expect(params!.scope).toContain("patient/Observation.read");
    expect(params!.scope).not.toContain(".rs");
  });

  it("uses a known EHR's own preference when its configuration lists no resource scopes", async () => {
    const epic = server("epic-sandbox");
    const params = await ehrLaunchParams(`https://app.example/launch.html?iss=${encodeURIComponent(epic.url + "/")}&launch=abc`, listsNothing);
    expect(params!.scope).toContain(`patient/Observation.${epic.scopeVersion === "v1" ? "read" : "rs"}`);
  });

  it("is not an EHR launch without both iss and launch", async () => {
    expect(ehrLaunchContext("http://localhost:5173/launch")).toBeNull();
    expect(ehrLaunchContext("http://localhost:5173/launch?iss=https://ehr.example/fhir")).toBeNull();
    expect(await ehrLaunchParams("http://localhost:5173/launch", listsNothing)).toBeNull();
  });
});

describe("standalone launch", () => {
  it("asks a SMART server to let the user pick a patient", async () => {
    const params = await standaloneLaunchParams("http://localhost:5173/launch", sandbox, undefined, listsNothing);

    expect(params).toMatchObject({ iss: sandbox.standaloneUrl, pkceMode: "required" });
    expect(sandbox.standaloneUrl).toMatch(/\/sim\/[\w-]+\/fhir$/);
    expect(params.scope).toMatch(/^launch\/patient openid fhirUser /);
    expect(params.launch).toBeUndefined();
  });

  it("starts at the server's own URL when it has no separate standalone URL", async () => {
    const vendor = { ...sandbox, standaloneUrl: undefined, url: "https://ehr.example/fhir" };
    expect(await standaloneLaunchParams("http://localhost:5173/launch", vendor, undefined, listsNothing)).toMatchObject({ iss: "https://ehr.example/fhir" });
  });

  it("opens an open development server directly on the chosen patient", async () => {
    expect(await standaloneLaunchParams("http://localhost:5173/launch", local, "kidney-mensah", listsNothing)).toEqual({
      fhirServiceUrl: local.url,
      patientId: "kidney-mensah",
      redirectUri: "http://localhost:5173/index.html",
    });
    expect(listsNothing).not.toHaveBeenCalled();
  });

  it("needs a patient for an open server", async () => {
    await expect(standaloneLaunchParams("http://localhost:5173/launch", local, undefined, listsNothing)).rejects.toThrow("Choose a patient");
  });
});

afterEach(() => listsNothing.mockClear());
