import { render, screen } from "@testing-library/react";
import type { EgfrPoint } from "@kidney/rules";
import { EgfrChart } from "./EgfrChart";

const points: EgfrPoint[] = [
  { date: "2025-06-12", value: 52, source: "reported", observationId: "e1" },
  { date: "2026-01-20", value: 51.6, source: "calculated", observationId: "c1" },
  { date: "2026-12-01", value: 24, source: "reported", observationId: "e2" },
];

it("describes the trend in text and links each point to its result", () => {
  render(<EgfrChart points={points} />);

  // A group, not an img: an img's children are presentational, which would hide the links from
  // assistive technology while they stay in the tab order (axe: nested-interactive).
  const chart = screen.getByRole("group", { name: /eGFR over time/ });
  expect(chart).toHaveAccessibleDescription("3 eGFR values, from 52 on 12 Jun 2025 to 24 on 1 Dec 2026.");
  expect(screen.getByRole("link", { name: "eGFR 24 on 1 Dec 2026" })).toHaveAttribute("href", "#lab-e2");
  expect(screen.getByRole("link", { name: "eGFR 52 on 20 Jan 2026, calculated from creatinine" })).toHaveAttribute("href", "#lab-c1");
});

it("shades all six KDIGO bands and explains calculated points", () => {
  const { container } = render(<EgfrChart points={points} />);

  expect([...container.querySelectorAll(".band")].map((b) => b.textContent)).toEqual(["G1", "G2", "G3a", "G3b", "G4", "G5"]);
  expect(screen.getByText(/Hollow points are calculated from creatinine/)).toBeInTheDocument();
});

it("handles a single result and no results", () => {
  const { rerender } = render(<EgfrChart points={[points[0]!]} />);
  expect(screen.getByRole("group", { name: /eGFR over time/ })).toHaveAccessibleDescription("One eGFR: 52 on 12 Jun 2025.");

  rerender(<EgfrChart points={[]} />);
  expect(screen.getByText("No eGFR or creatinine results to chart.")).toBeInTheDocument();
});
