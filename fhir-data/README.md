# Demo patients

Six curated, **synthetic** patients, each built to exercise one part of the kidney logic. They
are loaded into the local FHIR server by `load.sh` on every `docker compose up` (transactions of
PUTs with fixed IDs, so reloading changes nothing).

Every resource carries the tag
`https://github.com/EddyKaggia/smart-cds-kidney-safe-prescribing|kidney-demo`, which the app's
development launch uses to list them.

| Patient (ID) | Story | What it tests |
|---|---|---|
| **Mr. Daniel Mensah**, 71 (`kidney-mensah`) | Type 2 diabetes and hypertension. eGFR falls from 52 to 24 over 18 months (CKD G4), uACR 62 → 110 mg/g (A2). CKD is **not** on his problem list. On metformin, ibuprofen as needed, lisinopril and furosemide | The README's clinical story: staging G4 A2, "CKD not on problem list", metformin contraindicated below 30, NSAID with an ACE inhibitor and a diuretic ("triple whammy") |
| **Mrs. Grace Owusu**, 64 (`kidney-owusu`) | Normal kidney function (eGFR ~80), then one admission with urinary sepsis: eGFR 28 on 10 Nov 2026, recovering to 76 by 5 Dec. Takes naproxen for knee osteoarthritis | **Chronicity:** an acute kidney injury must not be labelled CKD (she stages G2 A1, no CKD). Naproxen is still flagged, for the recent drop |
| **Mr. Tomas Silva**, 58 (`kidney-silva`) | The lab reports creatinine only, no eGFR: 1.55, 1.62, 1.70 mg/dL over 9 months. Weight 95 kg. On gabapentin | eGFR recalculated with CKD-EPI 2021 (about 52, 49, 46: G3a, persistent). Gabapentin is dosed by **creatinine clearance** (Cockcroft-Gault), not eGFR: CrCl 64 mL/min, so the usual dose range, although the eGFR is 46 |
| **Ms. Aisha Rahman**, 45 (`kidney-rahman`) | Type 2 diabetes, normal kidney function (eGFR 96–101), uACR 12 mg/g. On metformin | No false alarms: metformin is fine here |
| **Mrs. Mei Chen**, 78 (`kidney-chen`) | Type 2 diabetes. eGFR 43 → 37 over 14 months (CKD G3b), uACR 48 → 52 mg/g (A2). CKD is on her problem list. Still on metformin 1000 mg twice daily, and atorvastatin | The **population view**: G3b with metformin to review (eGFR 30 to 44), so she is on the pharmacist's list |
| **Mr. Robert Keane**, 69 (`kidney-keane`) | Hypertension. eGFR 42 → 38 (CKD G3b), uACR 20 mg/g (A1), CKD on the problem list. On amlodipine, atorvastatin and acetaminophen | The population view's **no false alarms**: G3b, but nothing the rules flag, so he is not on the list |

Three practitioners (`kidney-dr-brooks`, `kidney-dr-reyes`, `kidney-dr-natarajan`) prescribe
the medications and are the users for an EHR launch, since `openid fhirUser` needs a signed-in
user. Each patient has at least one encounter.

## How the values were chosen

- Where both are present, creatinine and eGFR agree: each creatinine was solved from its eGFR
  with the CKD-EPI 2021 (race-free) equation at the patient's age on the day, and reproduces it
  to within 0.5 mL/min/1.73m².
- Codes: LOINC for labs (`98979-8` eGFR CKD-EPI 2021, `2160-0` creatinine, `9318-7` uACR,
  `2823-3` potassium, `29463-7` body weight), SNOMED CT for conditions, RxNorm **ingredient**
  codes for medications (for example `6809` metformin). Real EHRs often send product-level RxNorm
  codes; the rules will need to map those to ingredients.
- Units are UCUM. Creatinine is in mg/dL and uACR in mg/g, as US labs report them.

## Launching as a demo patient

**From the local SMART launcher (EHR launch).** Open <http://localhost:9090>, set the app's
launch URL to `http://localhost:5173/launch`, choose a patient, a provider and an **encounter**,
and launch.

Choose a specific encounter or "None". The launcher's automatic encounter choice fails against
this server: it builds the lookup URL with a leading slash, which drops the FHIR server's `/fhir`
path (smart-launcher-v2, `getFirstEncounterId`).

**Without sign-in (development).** Open <http://localhost:5173/launch>, choose "Local FHIR
server (development)" and a patient.
