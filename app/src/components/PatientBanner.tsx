import { ageInYears, displayName, medicalRecordNumber } from "../fhir/patient";

const GENDER: Record<string, string> = { male: "Male", female: "Female", other: "Other", unknown: "Unknown" };

export function PatientBanner({ patient, today }: { patient: fhir4.Patient; today: Date }) {
  const age = ageInYears(patient.birthDate, today);
  const mrn = medicalRecordNumber(patient);
  return (
    <header className="patient-banner" aria-label="Patient">
      <h1>{displayName(patient)}</h1>
      <dl>
        {age !== undefined && (
          <div><dt>Age</dt><dd>{age}</dd></div>
        )}
        {patient.gender && (
          <div><dt>Sex</dt><dd>{GENDER[patient.gender] ?? patient.gender}</dd></div>
        )}
        {patient.birthDate && (
          <div><dt>Born</dt><dd>{patient.birthDate}</dd></div>
        )}
        {mrn && (
          <div><dt>MRN</dt><dd>{mrn}</dd></div>
        )}
      </dl>
    </header>
  );
}
