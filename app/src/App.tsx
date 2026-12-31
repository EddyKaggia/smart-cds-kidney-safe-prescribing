import { useEffect, useMemo, useState } from "react";
import { assessCkd, factsFromFhir, plainLanguageSummary, reviewMedications } from "@kidney/rules";
import { EgfrChart } from "./components/EgfrChart";
import { KidneySummary } from "./components/KidneySummary";
import { MedicationReview } from "./components/MedicationReview";
import { PatientBanner } from "./components/PatientBanner";
import { RenalLabTable } from "./components/RenalLabTable";
import {
  loadConditions,
  loadMedicationRequests,
  loadObservations,
  loadPatient,
  renalLabResults,
} from "./fhir/queries";
import type { FhirSource } from "./fhir/source";

/** A part that may fail on its own, e.g. when the EHR did not grant that scope. */
type Part<T> = { ok: true; value: T } | { ok: false; error: string };

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | {
      status: "ready";
      patient: fhir4.Patient;
      observations: fhir4.Observation[];
      conditions: Part<fhir4.Condition[]>;
      medications: Part<fhir4.MedicationRequest[]>;
    };

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

function part<T>(promise: Promise<T>): Promise<Part<T>> {
  return promise.then((value) => ({ ok: true as const, value }), (e: unknown) => ({ ok: false as const, error: messageOf(e) }));
}

/** The local calendar date, as the rules expect it (YYYY-MM-DD). */
function isoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function App({ source, today = new Date() }: { source: FhirSource; today?: Date }) {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    // In parallel: at the point of care every second counts. The patient and their results are
    // needed for anything; the problem list and medications can fail without hiding the rest.
    Promise.all([loadPatient(source), loadObservations(source), part(loadConditions(source)), part(loadMedicationRequests(source))])
      .then(([patient, observations, conditions, medications]) =>
        !cancelled && setState({ status: "ready", patient, observations, conditions, medications }),
      )
      .catch((e: unknown) => !cancelled && setState({ status: "error", message: messageOf(e) }));
    return () => {
      cancelled = true;
    };
  }, [source]);

  const todayIso = isoDate(today);
  const derived = useMemo(() => {
    if (state.status !== "ready") return undefined;
    const facts = factsFromFhir({
      patient: state.patient,
      observations: state.observations,
      conditions: state.conditions.ok ? state.conditions.value : [],
      medicationRequests: state.medications.ok ? state.medications.value : [],
    });
    const assessed = assessCkd(facts);
    // Without the problem list, the app cannot know whether CKD is on it.
    const assessment = state.conditions.ok ? assessed : { ...assessed, problemListGap: false };
    const reviews = reviewMedications(facts, assessment, todayIso);
    return { assessment, reviews, summary: plainLanguageSummary(assessment, reviews), labs: renalLabResults(state.observations) };
  }, [state, todayIso]);

  if (state.status === "loading") {
    return <main className="app" aria-busy="true"><p className="loading">Loading kidney results…</p></main>;
  }
  if (state.status === "error" || !derived) {
    return (
      <main className="app">
        <p role="alert" className="error">Could not load this patient's data: {state.status === "error" ? state.message : ""}</p>
      </main>
    );
  }
  return (
    <main className="app">
      <PatientBanner patient={state.patient} today={today} />
      <p className="disclaimer">Synthetic data. Illustrative rules: not for clinical use.</p>
      <div className="dashboard">
        <KidneySummary
          assessment={derived.assessment}
          summary={derived.summary}
          problemListError={state.conditions.ok ? undefined : state.conditions.error}
        />
        <MedicationReview reviews={derived.reviews} error={state.medications.ok ? undefined : state.medications.error} />
      </div>
      <EgfrChart points={derived.assessment.egfr} />
      <RenalLabTable results={derived.labs} />
      <footer className="source">Data from {source.serverUrl}</footer>
    </main>
  );
}
