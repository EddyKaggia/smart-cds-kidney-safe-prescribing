import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FHIR_SERVERS } from "../config";
import { StandaloneLaunch } from "./StandaloneLaunch";

const noScopes = vi.fn().mockResolvedValue(undefined);

const demoPatients: fhir4.Bundle = {
  resourceType: "Bundle",
  type: "searchset",
  entry: [
    { resource: { resourceType: "Patient", id: "kidney-mensah", name: [{ given: ["Daniel"], family: "Mensah" }] } },
    { resource: { resourceType: "Patient", id: "kidney-owusu", name: [{ given: ["Grace"], family: "Owusu" }] } },
  ],
};

it("launches against the SMART sandbox, where the user signs in and picks a patient", async () => {
  const onLaunch = vi.fn();
  render(<StandaloneLaunch launchPage="http://localhost:5173/launch" onLaunch={onLaunch} fetchJson={vi.fn()} discover={noScopes} />);

  await userEvent.click(screen.getByRole("button", { name: "Launch" }));

  // The sandbox refuses a standalone launch without launch options in the URL.
  const iss = expect.stringMatching(/^https:\/\/launch\.smarthealthit\.org\/v\/r4\/sim\/[\w-]+\/fhir$/);
  await waitFor(() => expect(onLaunch).toHaveBeenCalledWith(expect.objectContaining({ iss })));
  expect(noScopes).toHaveBeenCalledWith(iss);
});

it("lists the demo patients on the local server and opens the one chosen", async () => {
  const onLaunch = vi.fn();
  const fetchJson = vi.fn().mockResolvedValue(demoPatients);
  render(<StandaloneLaunch launchPage="http://localhost:5173/launch" onLaunch={onLaunch} fetchJson={fetchJson} discover={noScopes} />);

  await userEvent.click(screen.getByRole("radio", { name: /Local FHIR server/ }));
  await userEvent.selectOptions(await screen.findByRole("combobox", { name: "Patient" }), "Grace Owusu");
  await userEvent.click(screen.getByRole("button", { name: "Launch" }));

  expect(fetchJson.mock.calls[0]![0]).toContain("/Patient?_tag=");
  await waitFor(() => expect(onLaunch).toHaveBeenCalledWith(expect.objectContaining({
    fhirServiceUrl: FHIR_SERVERS.find((s) => s.id === "local")!.url,
    patientId: "kidney-owusu",
  })));
});

it("says when the local server is not running", async () => {
  render(<StandaloneLaunch launchPage="http://localhost:5173/launch" onLaunch={vi.fn()}
                           fetchJson={vi.fn().mockRejectedValue(new Error("connection refused"))} />);

  await userEvent.click(screen.getByRole("radio", { name: /Local FHIR server/ }));

  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Is docker compose running?"));
  expect(screen.getByRole("button", { name: "Launch" })).toBeDisabled();
});

it("hides the local servers on a hosted copy of the app", () => {
  render(<StandaloneLaunch launchPage="https://eddykaggia.github.io/smart-cds-kidney-safe-prescribing/launch.html"
                           onLaunch={vi.fn()} fetchJson={vi.fn()} discover={noScopes} />);

  expect(screen.getByRole("radio", { name: /SMART Health IT sandbox/ })).toBeChecked();
  expect(screen.queryByRole("radio", { name: /Local/ })).toBeNull();
});
