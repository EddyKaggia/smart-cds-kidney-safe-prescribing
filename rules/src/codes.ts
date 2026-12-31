/**
 * Code systems and the codes the rules recognise. Every list here is a small, reviewed value set:
 * adding a code is a clinical decision, so it is made in one place.
 */

export const LOINC = "http://loinc.org";
export const SNOMED = "http://snomed.info/sct";
export const RXNORM = "http://www.nlm.nih.gov/research/umls/rxnorm";
export const ICD10CM = "http://hl7.org/fhir/sid/icd-10-cm";

export type LabKind = "egfr" | "creatinine" | "uacr" | "potassium" | "weight";

export interface LabCode {
  code: string;
  label: string;
  kind: LabKind;
}

/**
 * LOINC codes for the results the rules use. EHRs report eGFR under different codes depending
 * on the equation the lab used, so all of them are accepted and each result keeps its label.
 */
export const LAB_CODES: readonly LabCode[] = [
  { code: "98979-8", label: "eGFR (CKD-EPI 2021)", kind: "egfr" },
  { code: "62238-1", label: "eGFR (CKD-EPI 2009)", kind: "egfr" },
  { code: "33914-3", label: "eGFR (MDRD)", kind: "egfr" },
  { code: "2160-0", label: "Creatinine, serum", kind: "creatinine" },
  { code: "14682-9", label: "Creatinine, serum (molar)", kind: "creatinine" },
  { code: "9318-7", label: "Albumin/creatinine ratio, urine", kind: "uacr" },
  { code: "2823-3", label: "Potassium, serum", kind: "potassium" },
  { code: "29463-7", label: "Body weight", kind: "weight" },
];

interface Codeable {
  coding?: { system?: string; code?: string }[];
}

export function labCodeOf(code: Codeable | undefined): LabCode | undefined {
  for (const coding of code?.coding ?? []) {
    if (coding.system !== LOINC) continue;
    const known = LAB_CODES.find((c) => c.code === coding.code);
    if (known) return known;
  }
  return undefined;
}

/**
 * RxNorm ingredient codes, by the group a rule needs. Real EHRs often send product-level codes
 * (a strength and form, e.g. "metformin 500 mg oral tablet"); mapping those to ingredients needs
 * RxNorm's relationships and is not done here.
 */
export const INGREDIENTS = {
  metformin: ["6809"],
  nsaids: [
    "5640", // ibuprofen
    "7258", // naproxen
    "3355", // diclofenac
    "140587", // celecoxib
  ],
  aceInhibitorsAndArbs: [
    "29046", // lisinopril
    "3827", // enalapril
    "35296", // ramipril
    "52175", // losartan
    "69749", // valsartan
  ],
  diuretics: [
    "4603", // furosemide
    "1808", // bumetanide
    "5487", // hydrochlorothiazide
    "9997", // spironolactone
  ],
  gabapentin: ["25480"],
} as const;

/** Problem-list codes that mean chronic kidney disease is already recorded. */
export const CKD_CONDITION_CODES = {
  snomed: [
    "709044004", // chronic kidney disease
    "431855005", // CKD stage 1
    "431856006", // CKD stage 2
    "433144002", // CKD stage 3
    "700378005", // CKD stage 3a
    "700379002", // CKD stage 3b
    "431857002", // CKD stage 4
    "433146000", // CKD stage 5
    "46177005", // end-stage renal disease
  ],
  /** ICD-10-CM N18 and all its subcodes (N18.1 to N18.9). */
  icd10Prefix: "N18",
} as const;

export function isCkdCode(system: string | undefined, code: string | undefined): boolean {
  if (!code) return false;
  if (system === SNOMED) return (CKD_CONDITION_CODES.snomed as readonly string[]).includes(code);
  if (system === ICD10CM) return code.toUpperCase().startsWith(CKD_CONDITION_CODES.icd10Prefix);
  return false;
}
