import type { LabResult } from "../fhir/queries";
import { DataTable } from "./DataTable";

function formatDate(iso: string | undefined): string {
  if (!iso) return "Date unknown";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function formatValue(result: LabResult): string {
  if (result.value !== undefined) return `${result.value} ${result.unit ?? ""}`.trim();
  return result.text ?? "No value";
}

/** Kidney labs, newest first. Also the text alternative to the trend chart, whose points link to these rows. */
export function RenalLabTable({ results }: { results: LabResult[] }) {
  if (results.length === 0) {
    return <p className="empty">No eGFR, creatinine, urine albumin or potassium results for this patient.</p>;
  }
  return (
    <DataTable className="labs" caption="Kidney function results">
      <thead>
        <tr><th scope="col">Date</th><th scope="col">Test</th><th scope="col">Result</th><th scope="col">Status</th></tr>
      </thead>
      <tbody>
        {results.map((r) => (
          <tr key={r.id} id={`lab-${r.id}`}>
            <td>{formatDate(r.date)}</td>
            <td>{r.lab.label}</td>
            <td className="value">{formatValue(r)}</td>
            <td>{r.status === "final" ? "Final" : r.status}</td>
          </tr>
        ))}
      </tbody>
    </DataTable>
  );
}
