import { useEffect, useState } from "react";
import { PatientBanner } from "./components/PatientBanner";
import { RenalLabTable } from "./components/RenalLabTable";
import { loadPatient, loadRenalLabs, type LabResult } from "./fhir/queries";
import type { FhirSource } from "./fhir/source";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; patient: fhir4.Patient; labs: LabResult[] };

export function App({ source, today = new Date() }: { source: FhirSource; today?: Date }) {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    // In parallel: at the point of care every second counts.
    Promise.all([loadPatient(source), loadRenalLabs(source)])
      .then(([patient, labs]) => !cancelled && setState({ status: "ready", patient, labs }))
      .catch((e: unknown) =>
        !cancelled && setState({ status: "error", message: e instanceof Error ? e.message : String(e) }),
      );
    return () => {
      cancelled = true;
    };
  }, [source]);

  if (state.status === "loading") {
    return <main className="app" aria-busy="true"><p className="loading">Loading kidney results…</p></main>;
  }
  if (state.status === "error") {
    return (
      <main className="app">
        <p role="alert" className="error">Could not load this patient's data: {state.message}</p>
      </main>
    );
  }
  return (
    <main className="app">
      <PatientBanner patient={state.patient} today={today} />
      <RenalLabTable results={state.labs} />
      <footer className="source">Data from {source.serverUrl}</footer>
    </main>
  );
}
