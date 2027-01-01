/**
 * @kidney/rules: the clinical logic, in one tested package that the Kidney Dashboard and the
 * CDS Hooks service both use, so they never disagree (ADR-001). Pure functions, no I/O.
 */
export * from "./codes";
export * from "./units";
export * from "./kidney-function";
export * from "./facts";
export * from "./ckd-stage";
export * from "./drug-rules";
export * from "./summary";
export * from "./searches";
export * from "./population";
export { RULES_VERSION } from "./version";
export { formatDate, formatMonth, daysBetween } from "./format";
