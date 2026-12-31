/**
 * The lab codes come from the rules package, so the app asks the server for exactly the results
 * the rules use. The table shows the kidney results; body weight is only used for creatinine
 * clearance.
 */
import { LAB_CODES, type LabCode } from "@kidney/rules";

export { LOINC, LAB_CODES, labCodeOf, type LabCode } from "@kidney/rules";

export const TABLE_LAB_KINDS: ReadonlySet<LabCode["kind"]> = new Set(["egfr", "creatinine", "uacr", "potassium"]);

export const QUERY_LAB_CODES: readonly LabCode[] = LAB_CODES;
