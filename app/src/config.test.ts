import { clientIdFor, FHIR_SERVERS, serverForIss, smartLauncherStandaloneUrl, standaloneServers, type FhirServerOption } from "./config";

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

describe("SMART launcher", () => {
  it("starts a standalone launch at a URL carrying its launch options: provider sign-in and patient picker, PKCE", () => {
    const url = smartLauncherStandaloneUrl("https://launch.smarthealthit.org/v/r4/fhir");
    const sim = /\/v\/r4\/sim\/([\w-]+)\/fhir$/.exec(url)![1]!;
    const options = JSON.parse(atob(sim.replace(/-/g, "+").replace(/_/g, "/"))) as unknown[];
    expect(options).toHaveLength(17);
    expect(options[0]).toBe(2); // provider standalone launch
    expect(options.slice(4, 6)).toEqual([0, 0]); // the user signs in and approves
    expect(options[14]).toBe(0); // public client
    expect(options[15]).toBe(1); // PKCE
  });

  it("still recognises the launcher's EHR launches by the plain FHIR URL", () => {
    expect(serverForIss("https://launch.smarthealthit.org/v/r4/fhir")?.id).toBe("smart-sandbox");
    expect(serverForIss("http://localhost:9090/v/r4/fhir")?.id).toBe("local-launcher");
  });
});
