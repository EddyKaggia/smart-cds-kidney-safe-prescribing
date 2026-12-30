import { render, screen } from "@testing-library/react";
import { App } from "./App";
import type { FhirSource } from "./fhir/source";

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

function source(overrides: Partial<FhirSource> = {}): FhirSource {
  return {
    serverUrl: "http://fhir.test/fhir",
    patientId: "kidney-mensah",
    read: async <T extends fhir4.Resource>() => patient as unknown as T,
    search: async <T extends fhir4.Resource>() => [
      observation("e1", "98979-8", 24, "mL/min/1.73m2", "2026-12-01"),
      observation("c1", "2160-0", 2.62, "mg/dL", "2026-12-01"),
    ] as unknown as T[],
    ...overrides,
  };
}

it("shows the patient and their kidney results", async () => {
  render(<App source={source()} today={new Date(2026, 11, 30)} />);

  expect(await screen.findByRole("heading", { name: "Daniel Mensah" })).toBeInTheDocument();
  expect(screen.getByText("71")).toBeInTheDocument();
  expect(screen.getByRole("table", { name: "Kidney function results" })).toBeInTheDocument();
  expect(screen.getByText("24 mL/min/1.73m2")).toBeInTheDocument();
  expect(screen.getByText("Creatinine, serum")).toBeInTheDocument();
  expect(screen.getByText(/Data from http:\/\/fhir.test\/fhir/)).toBeInTheDocument();
});

it("says so when there are no kidney results", async () => {
  render(<App source={source({ search: async () => [] })} />);

  expect(await screen.findByText(/No eGFR, creatinine or urine albumin results/)).toBeInTheDocument();
});

it("explains a failure instead of showing an empty page", async () => {
  render(<App source={source({ read: async () => { throw new Error("HTTP 403: scope not granted"); } })} />);

  expect(await screen.findByRole("alert")).toHaveTextContent("HTTP 403: scope not granted");
});
