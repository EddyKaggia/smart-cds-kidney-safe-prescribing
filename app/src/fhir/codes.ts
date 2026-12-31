/**
 * The lab codes come from the rules package, as do the searches (rules/src/searches.ts), so the
 * app asks for exactly the results the rules use. The table shows the kidney results; body weight
 * is only used for creatinine clearance.
 */
import type { LabCode } from "@kidney/rules";

export { LOINC, LAB_CODES, labCodeOf, type LabCode } from "@kidney/rules";

export const TABLE_LAB_KINDS: ReadonlySet<LabCode["kind"]> = new Set(["egfr", "creatinine", "uacr", "potassium"]);
