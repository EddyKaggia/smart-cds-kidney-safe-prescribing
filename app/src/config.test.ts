import { clientIdFor, FHIR_SERVERS, serverForIss, standaloneServers, type FhirServerOption } from "./config";

const ids = (servers: FhirServerOption[]) => servers.map((s) => s.id);
const withEpicRegistered = FHIR_SERVERS.map((s) => (s.id === "epic-sandbox" ? { ...s, clientId: "epic-client-123" } : s));

describe("standalone launch choices", () => {
  it("offers vendor sandboxes only once the app is registered with them", () => {
    const unregistered = FHIR_SERVERS.map((s) => (s.requiresRegistration ? { ...s, clientId: undefined } : s));
    expect(ids(standaloneServers("http://localhost:5173/launch", unregistered))).toEqual(["smart-sandbox", "local-launcher", "local"]);
    expect(ids(standaloneServers("http://localhost:5173/launch", withEpicRegistered.filter((s) => s.id !== "oracle-sandbox"))))
      .toEqual(["smart-sandbox", "epic-sandbox", "local-launcher", "local"]);
  });

  it("leaves out the local servers when the app is hosted, where they cannot be reached", () => {
    expect(ids(standaloneServers("https://eddykaggia.github.io/smart-cds-kidney-safe-prescribing/launch.html", withEpicRegistered)))
      .not.toContain("local");
    expect(ids(standaloneServers("https://eddykaggia.github.io/x/launch.html", withEpicRegistered))).not.toContain("local-launcher");
  });
});

describe("EHR launch", () => {
  it("recognises a known EHR from its iss, ignoring case and a trailing slash", () => {
    const epic = withEpicRegistered.find((s) => s.id === "epic-sandbox")!;
    const found = serverForIss("https://FHIR.epic.com/interconnect-fhir-oauth/api/FHIR/R4/", withEpicRegistered);
    expect(found?.id).toBe("epic-sandbox");
    expect(clientIdFor(found)).toBe(epic.clientId);
  });

  it("uses the default client ID for an EHR it does not know", () => {
    expect(serverForIss("https://ehr.example/fhir")).toBeUndefined();
    expect(clientIdFor(undefined)).toBe("kidney-dashboard");
  });
});
