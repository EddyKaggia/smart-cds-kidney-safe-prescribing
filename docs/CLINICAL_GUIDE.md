# Clinical guide: what this project does, for clinicians

*No programming knowledge is needed. Technical terms are explained in the [Glossary](GLOSSARY.md).*

> **Not for clinical use.** The rules below are illustrative, based on published guidance, and have not been through formal clinical safety assessment.

---

## The clinical problem

Renal-dose prescribing errors are common and avoidable. The data needed to prevent them is usually already in the EHR:

- **Lab results:** creatinine, eGFR, urine albumin:creatinine ratio (uACR).
- **Problem list:** often *missing* CKD even when the labs meet the criteria.
- **Medication list:** drugs that are fine at normal kidney function but harmful as it declines.

Clinicians have to piece these together under time pressure. This project does that work automatically and presents it **at the two moments it is most useful**: when reviewing a patient, and when signing a prescription.

---

## Part 1: The Kidney Dashboard (an app inside the EHR)

### How a clinician uses it

1. Open the patient's chart in the EHR as normal.
2. Click **Kidney Dashboard** in the EHR's app menu.
3. The app opens **already on the right patient**. No second login, no searching. (This is what **SMART on FHIR** provides.)

### What it shows

| Panel | Contents |
|---|---|
| **Kidney function trend** | eGFR over time, with the stage bands shaded behind the line and each point linked to its lab result |
| **CKD stage** | KDIGO G category (from eGFR) and A category (from uACR), e.g. **G3b A2** |
| **Diagnosis check** | "Meets CKD criteria but CKD is not on the problem list", with a suggestion to add it (adding it from the app needs write access, which is planned) |
| **Medication review** | Each current medication with a green / amber / red indicator and the reason, e.g. *"Metformin: contraindicated below eGFR 30 (current 24)"* |
| **Plain-language summary** | Two or three sentences suitable for a handover |

### How CKD is staged (KDIGO 2024)

**GFR categories**

| Stage | eGFR (mL/min/1.73m²) | Description |
|---|---|---|
| G1 | ≥ 90 | Normal or high |
| G2 | 60–89 | Mildly decreased |
| G3a | 45–59 | Mildly to moderately decreased |
| G3b | 30–44 | Moderately to severely decreased |
| G4 | 15–29 | Severely decreased |
| G5 | < 15 | Kidney failure |

**Albuminuria categories**

| Stage | uACR (mg/mmol) | uACR (mg/g) |
|---|---|---|
| A1 | < 3 | < 30 |
| A2 | 3–30 | 30–300 |
| A3 | > 30 | > 300 |

**Clinical safeguards built into the logic**
- **Chronicity:** CKD is only suggested when abnormal results persist for **more than 3 months**. A single low eGFR during an acute illness could be AKI and is not labelled as CKD.
- **Equation:** eGFR is recalculated from creatinine with the **2021 CKD-EPI equation (race-free)** if the lab did not report it.
- **eGFR vs creatinine clearance:** many drug labels use **creatinine clearance (Cockcroft-Gault)**, not eGFR. Each rule records which measure it is based on, and the app shows CrCl (using the most recent weight) where the rule requires it.

---

## Part 2: Advice cards when prescribing (CDS Hooks)

### How it appears to the prescriber

When a clinician presses **Sign** on a new prescription, the EHR asks this service for advice, and any relevant card appears in the EHR's own window:

```
┌──────────────────────────────────────────────────────────────┐
│ ⚠  Metformin: eGFR 24 mL/min/1.73m² (CKD G4)                 │
│                                                              │
│ Metformin is contraindicated when eGFR is below 30 due to    │
│ risk of lactic acidosis.                                     │
│                                                              │
│ Source: Metformin prescribing information (FDA, 2016 update) │
│                                                              │
│ [ Remove metformin order ]   [ Open Kidney Dashboard ]       │
│ [ Override – reason... ]                                     │
└──────────────────────────────────────────────────────────────┘
```

### Illustrative rule catalogue

| Drug / class | Rule (simplified) | Card type | Source |
|---|---|---|---|
| **Metformin** | eGFR < 30: contraindicated. 30–45: do not start; if already on it, review benefit vs risk. | Critical (< 30); warning (30–45) | FDA Drug Safety Communication, 2016 |
| **NSAIDs** (e.g. ibuprofen, naproxen) | Avoid with eGFR < 30. Caution in G3. Extra warning if also on an ACE inhibitor/ARB **and** a diuretic (the "triple whammy" AKI risk), or if eGFR fell sharply in the last 3 months and recovered (possible AKI). | Warning | KDIGO 2024 CKD guideline |
| **Gabapentin** | Dose reduction when CrCl < 60 mL/min. | Information with dose guidance | Gabapentin prescribing information |
| **Not on problem list** | CKD criteria met for > 3 months but no CKD diagnosis recorded | Information (`patient-view`) | KDIGO 2024 definition of CKD |

The catalogue is deliberately small and evidence-cited. Adding a drug means adding a reviewed rule with its source, not editing code in many places.

### Avoiding alert fatigue

Clinicians override most medication alerts because there are too many. This project is designed against that:

| Principle | How it is applied |
|---|---|
| **Interrupt only for hard stops** | Only contraindications produce a critical card. Dose guidance is informational. |
| **Be specific** | Every card shows the patient's actual eGFR or CrCl and the threshold that was crossed. |
| **Be actionable** | Cards offer one-click actions (remove, swap, open dashboard), not just text. |
| **Don't repeat yourself** | At signing, a card appears only for what the new order changes. A problem that was already there (an NSAID the patient already takes) is shown on the dashboard, not at every signature. |
| **Measure it** | Accept and override decisions are recorded (CDS Hooks feedback) so noisy rules can be found and fixed. |

---

## Part 3: The pharmacist's population view

A ward or practice pharmacist can open a list of **all patients with CKD G3b or worse who are on a flagged medication**. This turns individual alerts into a proactive review list. It uses **SMART Backend Services**, a secure system-to-system connection that does not depend on a clinician being logged in.

| Who is listed | Why |
|---|---|
| Latest eGFR below 45 (G3b, G4 or G5) | Where most renal dose changes start. The latest value, because dosing depends on current function |
| And at least one medication marked **Contraindicated** or **Review** | The same findings the dashboard and the prescribing alerts show. Dose guidance alone does not list a patient |
| Including a fall of 3 months or less | Shown as "could be acute": the dose still needs checking while function is low |

The most urgent are first: contraindications, then the lowest eGFR. A patient whose kidney function has recovered (Mrs. Owusu after her infection) is not listed, because only the latest value counts. A patient at G3b who takes nothing the rules flag (Mr. Keane) is not listed either: the list is for action, not for every patient with CKD.

The list is refreshed every 15 minutes in the demo, and on request.

---

## What this project is *not*

- It is **not** a substitute for clinical judgement, local formularies or pharmacist review.
- It is **not** a certified medical device and has not been through clinical safety assessment (e.g. DCB0129 in the UK, or FDA CDS guidance in the US).
- It does **not** use real patient data.

---

## Questions a clinician might ask

**"Does it work in my EHR?"**
It uses vendor-neutral standards (SMART on FHIR, CDS Hooks) that Epic, Oracle Health and others support. It is tested in their free developer sandboxes, but each hospital still decides which apps to enable.

**"Can it change my orders without me?"**
No. It can only *suggest*. Every action requires the clinician to click it.

**"What if the eGFR is from an acute illness?"**
The chronicity rule (> 3 months) stops CKD being suggested from one bad result. Prescribing cards use the most recent value, because dosing depends on current function, and they show the date of that result.

**"Why does it sometimes show creatinine clearance instead of eGFR?"**
Because many drug labels define their dose adjustments by creatinine clearance (Cockcroft-Gault). The app uses whichever measure the evidence for that drug uses.
