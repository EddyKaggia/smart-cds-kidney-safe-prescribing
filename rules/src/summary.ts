import type { CkdAssessment } from "./ckd-stage";
import type { MedicationReview } from "./drug-rules";
import { formatDate, formatMonth } from "./format";

/** Two or three plain sentences for a handover, built only from what the rules found. */
export function plainLanguageSummary(assessment: CkdAssessment, reviews: readonly MedicationReview[]): string[] {
  const sentences: string[] = [];
  const latest = assessment.latestEgfr;
  const egfr = latest && Math.round(latest.value);
  const uacr = assessment.latestUacr && `uACR ${Math.round(assessment.latestUacr.value)} mg/g`;

  switch (assessment.status) {
    case "no-results":
      sentences.push("No eGFR, creatinine or urine albumin results.");
      break;
    case "ckd": {
      const first = assessment.egfr[0];
      const trend =
        latest && first && first !== latest && Math.abs(Math.round(first.value) - egfr!) >= 5
          ? `, ${first.value > latest.value ? "down" : "up"} from ${Math.round(first.value)} in ${formatMonth(first.date)}`
          : "";
      const run = assessment.reducedEgfr?.persistent ? assessment.reducedEgfr : assessment.raisedUacr;
      const since = run ? ` Abnormal since ${formatMonth(run.since)}.` : "";
      sentences.push(
        latest
          ? `CKD ${assessment.stage}: eGFR ${egfr} on ${formatDate(latest.date)}${trend}.${since}`
          : `CKD by albuminuria: ${uacr}.${since}`,
      );
      break;
    }
    case "unconfirmed":
      sentences.push(
        assessment.reducedEgfr && latest
          ? `eGFR ${egfr} on ${formatDate(latest.date)} (${assessment.gfr}), reduced for 3 months or less: this could be acute kidney injury. Repeat to confirm before diagnosing CKD.`
          : `${uacr ?? "Albuminuria"} raised for 3 months or less. Repeat to confirm before diagnosing CKD.`,
      );
      break;
    case "no-ckd":
      sentences.push(
        `No CKD: ${[latest && `eGFR ${egfr} on ${formatDate(latest.date)}`, uacr].filter(Boolean).join(", ")}.`,
      );
      break;
  }

  if (assessment.problemListGap) sentences.push("CKD is not on the problem list.");

  const flagged = reviews.filter((r) => r.severity === "critical" || r.severity === "warning");
  if (flagged.length > 0) {
    sentences.push(
      `${flagged.length === 1 ? "1 medication needs" : `${flagged.length} medications need`} review: ${flagged
        .map((r) => `${r.medication.name} (${r.findings[0]!.summary.split(":")[0]!.toLowerCase()})`)
        .join(", ")}.`,
    );
  } else if (reviews.length > 0) {
    sentences.push("No medications flagged for kidney function.");
  }
  return sentences;
}
