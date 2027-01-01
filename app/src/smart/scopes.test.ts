import { chooseScopeVersion, discoverScopes, launchScopes, resourceScopes } from "./scopes";

describe("scopes", () => {
  it.each(["v1", "v2"] as const)("are read-only and limited to what the app uses (least privilege), %s", (version) => {
    for (const kind of ["ehr", "standalone"] as const) {
      const scope = launchScopes(kind, version);
      expect(scope.split(" ").filter((s) => s.startsWith("patient/"))).toEqual(resourceScopes(version));
      expect(scope).not.toMatch(/\*|\.write|\.c\b|\.u\b|\.d\b|offline_access/);
    }
    expect(resourceScopes(version)).toHaveLength(4);
  });

  it("follow the syntax the server lists for every resource the app reads", () => {
    const all = (suffix: string) => resourceScopes("v2").map((s) => s.replace(".rs", `.${suffix}`));
    expect(chooseScopeVersion(all("rs"), "v1")).toBe("v2");
    expect(chooseScopeVersion(all("read"), "v2")).toBe("v1");
    // Oracle Health's patient tenant: .rs for some resources, Observation only as .read and .s.
    const mixed = [...all("read"), "patient/Patient.rs", "patient/Condition.rs", "patient/MedicationRequest.rs", "patient/Observation.s"];
    expect(chooseScopeVersion(mixed, "v2")).toBe("v1");
    // Epic: no resource scopes listed, so the preference stands.
    expect(chooseScopeVersion(["launch", "openid", "fhirUser"], "v1")).toBe("v1");
    expect(chooseScopeVersion(undefined, "v2")).toBe("v2");
  });
});

describe("discovering a server's scopes", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads scopes_supported from .well-known/smart-configuration", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ scopes_supported: ["launch", "patient/Patient.read", 3] })));
    vi.stubGlobal("fetch", fetchMock);

    expect(await discoverScopes("https://ehr.example/fhir/")).toEqual(["launch", "patient/Patient.read"]);
    expect(fetchMock.mock.calls[0]![0]).toBe("https://ehr.example/fhir/.well-known/smart-configuration");
  });

  it.each([
    ["an error status", () => Promise.resolve(new Response("no", { status: 404 }))],
    ["no scopes_supported", () => Promise.resolve(new Response("{}"))],
    ["a network failure", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("gives up quietly on %s, leaving the choice to the preference", async (_, response) => {
    vi.stubGlobal("fetch", vi.fn(response));
    expect(await discoverScopes("https://ehr.example/fhir")).toBeUndefined();
  });
});
