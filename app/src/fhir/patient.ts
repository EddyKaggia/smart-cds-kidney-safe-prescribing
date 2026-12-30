/** Display helpers for a Patient. Pure functions, so they are easy to test. */

export function displayName(patient: fhir4.Patient): string {
  const names = patient.name ?? [];
  const name = names.find((n) => n.use === "official") ?? names.find((n) => n.use !== "old") ?? names[0];
  if (!name) return "Unnamed patient";
  if (name.text) return name.text;
  const given = (name.given ?? []).join(" ");
  return [name.prefix?.join(" "), given, name.family].filter(Boolean).join(" ") || "Unnamed patient";
}

/** Age in whole years on `today`, or undefined if the birth date is missing or partial. */
export function ageInYears(birthDate: string | undefined, today: Date): number | undefined {
  if (!birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return undefined;
  const [y, m, d] = birthDate.split("-").map(Number) as [number, number, number];
  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age--;
  return age;
}

/** The medical record number: the identifier typed MR (HL7 v2 table 0203), if there is one. */
export function medicalRecordNumber(patient: fhir4.Patient): string | undefined {
  return patient.identifier?.find((i) =>
    i.type?.coding?.some((c) => c.system === "http://terminology.hl7.org/CodeSystem/v2-0203" && c.code === "MR"),
  )?.value;
}
