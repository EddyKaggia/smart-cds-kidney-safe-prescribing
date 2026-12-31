import type { MedicationReview as Review, Severity } from "@kidney/rules";

/** Colour is never the only signal: each indicator has a text label too. */
const LABEL: Record<Severity | "none", string> = {
  critical: "Contraindicated",
  warning: "Review",
  info: "Dose guidance",
  ok: "No change",
  none: "No kidney rule",
};

export function MedicationReview({ reviews, error }: { reviews: readonly Review[]; error?: string | undefined }) {
  return (
    <section className="panel" aria-labelledby="meds-heading">
      <h2 id="meds-heading">Medication review</h2>
      {error ? (
        <p className="notice" role="note">Could not load the medication list: {error}</p>
      ) : reviews.length === 0 ? (
        <p className="empty">No active prescriptions.</p>
      ) : (
        <ul className="med-list">
          {reviews.map((r) => (
            <li key={r.medication.id} className={`med severity-${r.severity}`}>
              <div className="med-head">
                <span className="indicator" aria-hidden="true" />
                <span className="med-name">{r.medication.name}</span>
                <span className="severity-label">{LABEL[r.severity]}</span>
              </div>
              {r.medication.dosage && <p className="muted dosage">{r.medication.dosage}</p>}
              {r.findings.length > 0 && (
                <ul className="findings">
                  {r.findings.map((f) => (
                    <li key={`${f.ruleId}-${f.summary}`} className={`finding severity-${f.severity}`}>
                      <strong>{f.summary}</strong>
                      <p>{f.detail}</p>
                      <p className="muted rule-source">Based on {f.basis}. Source: {f.source}.</p>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
