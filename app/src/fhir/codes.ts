/**
 * LOINC codes for the kidney labs. EHRs report eGFR under different codes depending on the
 * equation the lab used, so the app asks for all of them and says which one each result is.
 */
export const LOINC = "http://loinc.org";

export interface LabCode {
  code: string;
  label: string;
  kind: "egfr" | "creatinine" | "uacr";
}

export const RENAL_LAB_CODES: LabCode[] = [
  { code: "98979-8", label: "eGFR (CKD-EPI 2021)", kind: "egfr" },
  { code: "62238-1", label: "eGFR (CKD-EPI 2009)", kind: "egfr" },
  { code: "33914-3", label: "eGFR (MDRD)", kind: "egfr" },
  { code: "2160-0", label: "Creatinine, serum", kind: "creatinine" },
  { code: "9318-7", label: "Albumin/creatinine ratio, urine", kind: "uacr" },
];

export function labCodeOf(observation: fhir4.Observation): LabCode | undefined {
  for (const coding of observation.code.coding ?? []) {
    if (coding.system !== LOINC) continue;
    const known = RENAL_LAB_CODES.find((c) => c.code === coding.code);
    if (known) return known;
  }
  return undefined;
}
