import { GFR_CATEGORIES, formatMonth, type CkdAssessment, type CkdStatus } from "@kidney/rules";

const STATUS: Record<CkdStatus, string> = {
  ckd: "Meets the KDIGO definition of CKD: abnormal for more than 3 months",
  unconfirmed: "Abnormal for 3 months or less: could be acute kidney injury, not yet CKD",
  "no-ckd": "Does not meet the criteria for CKD",
  "no-results": "No kidney results to stage",
};

export function KidneySummary({
  assessment,
  summary,
  problemListError,
}: {
  assessment: CkdAssessment;
  summary: readonly string[];
  /** Set when the problem list could not be read, so the app does not claim CKD is missing from it. */
  problemListError?: string | undefined;
}) {
  const description = GFR_CATEGORIES.find((c) => c.category === assessment.gfr)?.description;
  const run = assessment.reducedEgfr?.persistent ? assessment.reducedEgfr : assessment.raisedUacr?.persistent ? assessment.raisedUacr : undefined;
  return (
    <section className="panel kidney-summary" aria-labelledby="stage-heading">
      <h2 id="stage-heading">CKD stage</h2>
      <div className="stage-row">
        <p className={`stage-badge status-${assessment.status}`} aria-label={`Stage ${assessment.stage ?? "unknown"}`}>
          {assessment.stage ?? "–"}
        </p>
        <div>
          <p className="status">{STATUS[assessment.status]}</p>
          {description && <p className="muted">{assessment.gfr}: {description.toLowerCase()} kidney function{run ? `, since ${formatMonth(run.since)}` : ""}</p>}
        </div>
      </div>

      {assessment.problemListGap && (
        <p className="notice" role="note">
          <strong>Diagnosis check:</strong> meets the criteria for CKD {assessment.stage}, but CKD is not on the problem list.
          Consider adding it.
        </p>
      )}
      {assessment.ckdOnProblemList && <p className="muted">On the problem list: {assessment.ckdOnProblemList.name}</p>}
      {problemListError && (
        <p className="notice" role="note">Could not check the problem list: {problemListError}</p>
      )}

      <h3>Summary</h3>
      <p className="handover">{summary.join(" ")}</p>
    </section>
  );
}
