import { render, screen, within } from "@testing-library/react";
import { App } from "./App";
import type { FhirSource } from "./fhir/source";

const RXNORM = "http://www.nlm.nih.gov/research/umls/rxnorm";

const patient: fhir4.Patient = {
  resourceType: "Patient",
  id: "kidney-mensah",
  name: [{ use: "official", given: ["Daniel"], family: "Mensah" }],
  gender: "male",
  birthDate: "1955-03-14",
};

const observation = (id: string, code: string, value: number, unit: string, date: string): fhir4.Observation => ({
  resourceType: "Observation", id, status: "final",
  code: { coding: [{ system: "http://loinc.org", code }] },
  effectiveDateTime: date, valueQuantity: { value, unit },
});

const observations = [
  observation("e1", "98979-8", 41, "mL/min/1.73m2", "2026-02-10"),
  observation("e2", "98979-8", 24, "mL/min/1.73m2", "2026-12-01"),
  observation("c2", "2160-0", 2.74, "mg/dL", "2026-12-01"),
  observation("a2", "9318-7", 110, "mg/g", "2026-12-01"),
];

const conditions: fhir4.Condition[] = [{
  resourceType: "Condition", id: "dm", subject: { reference: "Patient/kidney-mensah" },
  clinicalStatus: { coding: [{ code: "active" }] },
  category: [{ coding: [{ code: "problem-list-item" }] }],
  code: { coding: [{ system: "http://snomed.info/sct", code: "44054006" }], text: "Diabetes mellitus type 2" },
}];

const medications: fhir4.MedicationRequest[] = [
  { resourceType: "MedicationRequest", id: "met", status: "active", intent: "order", subject: {},
    medicationCodeableConcept: { coding: [{ system: RXNORM, code: "6809" }], text: "Metformin 1000 mg tablet" } },
  { resourceType: "MedicationRequest", id: "statin", status: "active", intent: "order", subject: {},
    medicationCodeableConcept: { coding: [{ system: RXNORM, code: "83367" }], text: "Atorvastatin 40 mg tablet" } },
];

type Search = (query: string) => Promise<fhir4.Resource[]>;

function source(overrides: { read?: FhirSource["read"]; search?: Search } = {}): FhirSource {
  const search: Search = overrides.search ?? (async (query) =>
    query.startsWith("Observation") ? observations
    : query.startsWith("Condition") ? conditions
    : query.startsWith("MedicationRequest") ? medications
    : []);
  return {
    serverUrl: "http://fhir.test/fhir",
    patientId: "kidney-mensah",
    read: overrides.read ?? (async <T extends fhir4.Resource>() => patient as unknown as T),
    search: search as FhirSource["search"],
  };
}

const TODAY = new Date(2026, 11, 30);

it("shows the patient, CKD stage, diagnosis check, medication review, chart and results", async () => {
  render(<App source={source()} today={TODAY} />);

  expect(await screen.findByRole("heading", { name: "Daniel Mensah" })).toBeInTheDocument();
  expect(screen.getByText("71")).toBeInTheDocument();

  const stage = screen.getByRole("region", { name: "CKD stage" });
  expect(within(stage).getByLabelText("Stage G4 A2")).toBeInTheDocument();
  expect(within(stage).getByRole("note")).toHaveTextContent("CKD is not on the problem list");
  expect(within(stage).getByText(/CKD G4 A2: eGFR 24 on 1 Dec 2026, down from 41 in Feb 2026/)).toBeInTheDocument();

  const meds = screen.getByRole("region", { name: "Medication review" });
  const items = within(meds).getAllByRole("listitem").filter((li) => li.classList.contains("med"));
  expect(items.map((li) => li.querySelector(".med-name")?.textContent)).toEqual(["Metformin 1000 mg tablet", "Atorvastatin 40 mg tablet"]);
  expect(within(items[0]!).getByText("Contraindicated")).toBeInTheDocument();
  expect(within(items[0]!).getByText("Contraindicated: eGFR 24 (below 30)")).toBeInTheDocument();
  expect(within(items[1]!).getByText("No kidney rule")).toBeInTheDocument();

  expect(screen.getByRole("group", { name: /eGFR over time/ })).toBeInTheDocument();
  expect(screen.getByRole("table", { name: "Kidney function results" })).toBeInTheDocument();
  expect(screen.getByText("24 mL/min/1.73m2")).toBeInTheDocument();
  expect(screen.getByText(/Data from http:\/\/fhir.test\/fhir/)).toBeInTheDocument();
});

it("still shows the results when the medication list cannot be read", async () => {
  render(<App source={source({
    search: async (q) => {
      if (q.startsWith("MedicationRequest")) throw new Error("HTTP 403: scope not granted");
      return q.startsWith("Observation") ? observations : conditions;
    },
  })} today={TODAY} />);

  const meds = await screen.findByRole("region", { name: "Medication review" });
  expect(within(meds).getByRole("note")).toHaveTextContent("Could not load the medication list: HTTP 403: scope not granted");
  expect(screen.getByLabelText("Stage G4 A2")).toBeInTheDocument();
});

it("does not claim CKD is missing from a problem list it could not read", async () => {
  render(<App source={source({
    search: async (q) => {
      if (q.startsWith("Condition")) throw new Error("HTTP 403");
      return q.startsWith("Observation") ? observations : medications;
    },
  })} today={TODAY} />);

  const stage = await screen.findByRole("region", { name: "CKD stage" });
  expect(within(stage).getByRole("note")).toHaveTextContent("Could not check the problem list: HTTP 403");
  expect(within(stage).queryByText(/not on the problem list/)).not.toBeInTheDocument();
});

it("says so when there are no kidney results", async () => {
  render(<App source={source({ search: async () => [] })} today={TODAY} />);

  expect(await screen.findByText(/No eGFR, creatinine, urine albumin or potassium results/)).toBeInTheDocument();
  expect(screen.getByText("No kidney results to stage")).toBeInTheDocument();
  expect(screen.getByText("No active prescriptions.")).toBeInTheDocument();
});

it("explains a failure instead of showing an empty page", async () => {
  render(<App source={source({ read: async () => { throw new Error("HTTP 403: scope not granted"); } })} />);

  expect(await screen.findByRole("alert")).toHaveTextContent("HTTP 403: scope not granted");
});
