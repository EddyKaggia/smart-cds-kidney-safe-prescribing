import { formatDate } from "@kidney/rules";
import { useCallback, useEffect, useState } from "react";
import type { PopulationApi, ReviewListResponse, ReviewListRow } from "../population/api";
import { DataTable } from "./DataTable";

/** Colour is never the only signal: each indicator has a text label too. */
const LABEL: Record<string, string> = { critical: "Contraindicated", warning: "Review" };

interface Props {
  api: PopulationApi;
  /** How often to check while a run is in progress. */
  pollMs?: number;
}

/**
 * The pharmacist's review list: patients at CKD G3b or worse on a medication to review, from the
 * population service. Opened on its own, not from a patient's chart.
 */
export function ReviewList({ api, pollMs = 2000 }: Props) {
  const [data, setData] = useState<ReviewListResponse>();
  const [error, setError] = useState<string>();

  const load = useCallback(() => {
    api.get().then((d) => { setData(d); setError(undefined); }).catch(() => setError(`Cannot reach the population service at ${api.url}. Is docker compose running?`));
  }, [api]);

  useEffect(load, [load]);

  const running = data?.status.state === "running";
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(load, pollMs);
    return () => clearInterval(timer);
  }, [running, load, pollMs]);

  const runNow = () => {
    setData((d) => d && { ...d, status: { ...d.status, state: "running" } });
    api.run().then(load).catch(() => setError(`Cannot reach the population service at ${api.url}.`));
  };

  const list = data?.list;
  return (
    <main className="app review-list">
      <h1>Kidney review list</h1>
      <p>Patients with CKD <strong>G3b or worse</strong> (latest eGFR below 45) on a medication the kidney rules flag. For pharmacist review: the same rules as the Kidney Dashboard and the prescribing alerts.</p>
      {error && <p role="alert" className="error">{error}</p>}
      {data?.status.lastError && <p className="notice" role="note">The last update failed: {data.status.lastError}{list ? ". Showing the previous list." : ""}</p>}
      <div className="toolbar">
        <button type="button" onClick={runNow} disabled={running || !data}>{running ? "Updating…" : "Update now"}</button>
        {list && (
          <p className="muted" aria-live="polite">
            Updated {formatDate(list.generatedAt)} at {new Date(list.generatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.{" "}
            {list.rows.length} of {list.candidates} candidates listed{list.failed > 0 ? `; ${list.failed} could not be read` : ""}. Rules {list.rulesVersion}.
          </p>
        )}
      </div>
      {!data && !error && <p className="loading">Loading…</p>}
      {data && !list && !data.status.lastError && <p className="empty">No list yet: the first update is running.</p>}
      {list && list.rows.length === 0 && <p className="empty">No patients need review.</p>}
      {list && list.rows.length > 0 && (
        <DataTable className="labs review" caption={`${list.rows.length === 1 ? "1 patient" : `${list.rows.length} patients`}, most urgent first`}>
          <thead>
            <tr><th scope="col">Patient</th><th scope="col">Stage</th><th scope="col">Latest eGFR</th><th scope="col">Medications to review</th></tr>
          </thead>
          <tbody>{list.rows.map((row) => <Row key={row.patientId} row={row} />)}</tbody>
        </DataTable>
      )}
    </main>
  );
}

function Row({ row }: { row: ReviewListRow }) {
  return (
    <tr>
      <th scope="row">
        {row.name}
        <p className="muted">{[row.age !== undefined && `${row.age} years`, row.mrn && `MRN ${row.mrn}`].filter(Boolean).join(" · ")}</p>
      </th>
      <td>
        <strong>{row.stage}</strong>
        {row.status === "unconfirmed" && <p className="muted">Fall of 3 months or less: could be acute</p>}
        {row.problemListGap && <p className="muted">CKD not on the problem list</p>}
      </td>
      <td className="value">
        {row.latestEgfr.value}
        <p className="muted">{formatDate(row.latestEgfr.date)}{row.latestEgfr.calculated ? ", calculated from creatinine" : ""}</p>
      </td>
      <td>
        <ul className="review-meds">
          {row.medications.map((m) => (
            <li key={m.name} className={`med severity-${m.severity}`}>
              <span className="severity-label">{LABEL[m.severity] ?? m.severity}</span> {m.name}
              <p className="muted">{m.summary}</p>
            </li>
          ))}
        </ul>
      </td>
    </tr>
  );
}
