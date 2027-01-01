import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PopulationApi, ReviewListResponse } from "../population/api";
import { ReviewList } from "./ReviewList";

const list: ReviewListResponse = {
  status: { state: "idle", lastRun: "2026-12-30T09:00:00Z" },
  list: {
    generatedAt: "2026-12-30T09:00:00Z", rulesVersion: "0.1.0", fhirServer: "http://launcher/fhir", candidates: 5, failed: 0, durationMs: 500,
    rows: [
      { patientId: "kidney-mensah", name: "Daniel Kofi Mensah", age: 71, mrn: "KD100001", stage: "G4 A2", status: "ckd", problemListGap: true,
        latestEgfr: { value: 24, date: "2026-12-01T09:00:00Z", calculated: false }, severity: "critical",
        medications: [{ name: "Metformin 1000 mg tablet", severity: "critical", summary: "Contraindicated: eGFR 24 (below 30)" }] },
      { patientId: "kidney-chen", name: "Mei Chen", age: 78, mrn: "KD100005", stage: "G3b A2", status: "ckd", problemListGap: false,
        latestEgfr: { value: 37, date: "2026-12-07T09:00:00Z", calculated: false }, severity: "warning",
        medications: [{ name: "Metformin 500 mg tablet", severity: "warning", summary: "Review: eGFR 37 (30 to 44)" }] },
    ],
  },
};

const api = (overrides: Partial<PopulationApi> = {}): PopulationApi => ({ url: "http://localhost:8092", get: vi.fn().mockResolvedValue(list), run: vi.fn().mockResolvedValue(undefined), ...overrides });

it("shows the patients to review, most urgent first, with a text label for each severity", async () => {
  render(<ReviewList api={api()} />);

  const rows = within(await screen.findByRole("table", { name: /2 patients, most urgent first/ })).getAllByRole("row").slice(1);
  expect(rows.map((r) => within(r).getByRole("rowheader").textContent)).toEqual([expect.stringContaining("Daniel Kofi Mensah"), expect.stringContaining("Mei Chen")]);
  expect(rows[0]).toHaveTextContent("Contraindicated Metformin 1000 mg tablet");
  expect(rows[0]).toHaveTextContent("CKD not on the problem list");
  expect(rows[1]).toHaveTextContent("Review Metformin 500 mg tablet");
  expect(screen.getByText(/2 of 5 candidates listed/)).toBeInTheDocument();
});

it("asks the service to update, and polls until it is done", async () => {
  const running: ReviewListResponse = { ...list, status: { state: "running" } };
  const get = vi.fn().mockResolvedValueOnce(list).mockResolvedValueOnce(running).mockResolvedValue(list);
  const service = api({ get });
  render(<ReviewList api={service} pollMs={10} />);

  await userEvent.click(await screen.findByRole("button", { name: "Update now" }));

  expect(service.run).toHaveBeenCalled();
  await waitFor(() => expect(get.mock.calls.length).toBeGreaterThanOrEqual(3));
  expect(await screen.findByRole("button", { name: "Update now" })).toBeEnabled();
});

it("keeps the previous list when the last update failed, and says so", async () => {
  render(<ReviewList api={api({ get: vi.fn().mockResolvedValue({ ...list, status: { state: "idle", lastError: "Token request refused (HTTP 401)" } }) })} />);
  expect(await screen.findByRole("note")).toHaveTextContent("The last update failed: Token request refused (HTTP 401). Showing the previous list.");
  expect(screen.getByRole("table")).toBeInTheDocument();
});

it("says when the service cannot be reached", async () => {
  render(<ReviewList api={api({ get: vi.fn().mockRejectedValue(new TypeError("Failed to fetch")) })} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Cannot reach the population service at http://localhost:8092");
});

it("says when no one needs review", async () => {
  render(<ReviewList api={api({ get: vi.fn().mockResolvedValue({ ...list, list: { ...list.list!, rows: [] } }) })} />);
  expect(await screen.findByText("No patients need review.")).toBeInTheDocument();
});
