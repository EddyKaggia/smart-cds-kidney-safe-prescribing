import { useEffect, useState } from "react";
import type { fhirclient } from "fhirclient/types";
import { DEMO_PATIENT_TAG, standaloneServers, type FhirServerOption } from "../config";
import { displayName } from "../fhir/patient";
import { standaloneLaunchParams } from "../smart/launch";
import type { DiscoverScopes } from "../smart/scopes";

interface Props {
  launchPage: string;
  onLaunch: (params: fhirclient.AuthorizeParams) => void;
  fetchJson?: (url: string) => Promise<unknown>;
  servers?: FhirServerOption[];
  discover?: DiscoverScopes;
}

const defaultFetch = async (url: string) => {
  const response = await fetch(url, { headers: { Accept: "application/fhir+json" } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
};

/**
 * Standalone launch: the app is opened directly, not from inside an EHR, so the user chooses
 * the FHIR server. The local development server has no sign-in, so the patient is chosen here.
 */
export function StandaloneLaunch({ launchPage, onLaunch, fetchJson = defaultFetch, servers = standaloneServers(launchPage), discover }: Props) {
  const [serverId, setServerId] = useState(servers[0]?.id ?? "");
  const [patients, setPatients] = useState<fhir4.Patient[]>([]);
  const [patientId, setPatientId] = useState("");
  const [error, setError] = useState<string>();
  const [launching, setLaunching] = useState(false);
  const server = servers.find((s) => s.id === serverId);

  useEffect(() => {
    if (server?.auth !== "open") return;
    let cancelled = false;
    setError(undefined);
    fetchJson(`${server.url}/Patient?_tag=${encodeURIComponent(DEMO_PATIENT_TAG)}&_count=50`)
      .then((bundle) => {
        if (cancelled) return;
        const found = ((bundle as fhir4.Bundle).entry ?? [])
          .map((e) => e.resource)
          .filter((r): r is fhir4.Patient => r?.resourceType === "Patient");
        setPatients(found);
        setPatientId(found[0]?.id ?? "");
      })
      .catch(() => !cancelled && setError(`Cannot reach ${server.url}. Is docker compose running?`));
    return () => {
      cancelled = true;
    };
  }, [server, fetchJson]);

  const launch = (event: React.FormEvent) => {
    event.preventDefault();
    if (!server) return;
    setLaunching(true);
    standaloneLaunchParams(launchPage, server, patientId || undefined, discover)
      .then(onLaunch)
      .catch((e: unknown) => setError(String(e)))
      .finally(() => setLaunching(false));
  };

  return (
    <main className="app launch">
      <h1>Kidney Dashboard</h1>
      <p>Usually opened from inside the EHR. To try it on its own, choose a FHIR server.</p>
      <form onSubmit={launch}>
        <fieldset>
          <legend>FHIR server</legend>
          {servers.map((s) => (
            <label key={s.id} className="server">
              <input type="radio" name="server" value={s.id} checked={s.id === serverId}
                     onChange={() => setServerId(s.id)} />
              <span><strong>{s.name}</strong><br />{s.description}</span>
            </label>
          ))}
        </fieldset>
        {server?.auth === "open" && (
          <label className="patient">
            Patient
            <select value={patientId} onChange={(e) => setPatientId(e.target.value)} disabled={patients.length === 0}>
              {patients.map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}
            </select>
          </label>
        )}
        {error && <p role="alert" className="error">{error}</p>}
        <button type="submit" disabled={launching || !server || (server.auth === "open" && !patientId)}>Launch</button>
      </form>
    </main>
  );
}
