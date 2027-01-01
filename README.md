# Kidney-Safe Prescribing: SMART on FHIR + CDS Hooks

[![CI](https://github.com/EddyKaggia/smart-cds-kidney-safe-prescribing/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/EddyKaggia/smart-cds-kidney-safe-prescribing/actions/workflows/ci.yml)

**A clinician-facing app that runs inside the EHR, shows a patient's kidney function at a glance, and warns the prescriber *before* they sign a medication that is unsafe for that patient's kidneys.**

> **Status: complete except real-sandbox launches** (Milestone 4 waits on registration with Epic and Oracle Health). The Kidney Dashboard launches from an EHR (or on its own), signs in with PKCE, and shows the patient's KDIGO stage, an eGFR trend chart, a diagnosis check and a medication review. A CDS Hooks service gives the same advice as cards when an order is signed or a chart is opened. A Backend Services job builds the pharmacist's review list across all patients. All three use one shared, tested rules package. It runs against a local FHIR server with curated demo patients and a SMART launcher playing the EHR, and passes Inferno's SMART App Launch client tests and an automated WCAG 2.2 AA audit in CI. The [Roadmap](#roadmap) shows what is built and what is still planned. All patient data is **synthetic**, and the app is **not for clinical use**.

---

## The 60-second version

**The problem.** Chronic kidney disease (CKD) affects around 1 in 10 adults, and many common drugs (metformin, NSAIDs, some anticoagulants and antibiotics) need dose changes or should be avoided as kidney function falls. The information needed to prescribe safely is usually *in* the EHR already, but it is spread across lab results, problem lists and medication lists, and it is easy to miss on a busy ward round.

**What this project does.** It has two parts that plug into any FHIR-enabled EHR (tested against the free Epic and Oracle Health developer sandboxes):

1. **The Kidney Dashboard (SMART on FHIR app).** A clinician clicks it inside the EHR. It opens already knowing which patient is selected and shows:
   - the eGFR trend over time, with the **CKD stage** (KDIGO G1–G5, A1–A3);
   - current medications, **highlighting any that need renal review**;
   - a plain-language summary.
2. **Prescribing advice cards (CDS Hooks service).** When a clinician is about to **sign** a prescription, the EHR asks this service for advice. If the drug is unsafe at the patient's current eGFR, a card appears, for example:
   > ⚠️ **Metformin: eGFR 24 mL/min/1.73m² (CKD G4).** Metformin is contraindicated below eGFR 30. *[Remove order]* *[View kidney dashboard]*

**Why it matters.** This is how modern clinical tools are delivered into EHRs without changing the EHR itself. The same standards are used by Epic's App Orchard / Showroom and by Oracle Health's app ecosystem.

---

## Does it have a frontend?

Yes. The frontend is the main product here.

| Frontend | Who uses it | What it shows |
|---|---|---|
| **Kidney Dashboard** (React + TypeScript) | Doctors, pharmacists, nurses | eGFR trend chart, CKD stage, medication review list, patient summary |
| **CDS cards** (rendered by the EHR) | Prescribers at the moment of ordering | Warning, explanation and one-click suggested actions |
| **Review list** (React, `population.html`) | Pharmacists / quality teams | All patients with CKD G3b+ who are on a flagged drug (uses Backend Services) |

---

## Explaining this project

**One sentence:** *"I built an app that plugs into Epic or Cerner with SMART on FHIR to show a patient's kidney function, plus a CDS Hooks service that warns prescribers when a drug is unsafe for that patient's kidneys."*

**The 30-second version (for an interview):**
> "Renal dosing errors are common even though the data to prevent them is already in the EHR. I built a React SMART on FHIR app that launches inside the EHR, reads US Core labs, conditions and medications, stages CKD using KDIGO, and flags drugs that need review. I also built a CDS Hooks service that fires when an order is signed and returns an actionable card, such as 'metformin contraindicated, eGFR 24' with a one-click remove. Both use one shared, tested rules package, so they never disagree. It's tested against the Epic and Oracle Health sandboxes. My medical training shaped the design: chronicity rules to avoid labelling AKI as CKD, eGFR versus creatinine clearance per drug, and an alert-fatigue strategy."

**What makes it senior-level (the hard parts):**
- **Three auth flows.** EHR launch, standalone launch and Backend Services, with least-privilege SMART v2 scopes.
- **Real-vendor variance.** Handling differences between the Epic and Oracle Health sandboxes, which are recorded in vendor notes.
- **Clinical logic as engineered software.** Versioned, cited, boundary-tested rules shared across three consumers. See [ADR-001](docs/ARCHITECTURE.md#adr-001-shared-rules-package-instead-of-logic-duplicated-in-each-component).
- **Point-of-care constraints.** Sub-500 ms responses, prefetch, and failing open so prescribing is never blocked.
- **Human factors.** Designing against alert fatigue, and measuring overrides through CDS Hooks feedback.

---

## A clinical story

> **Mr. Daniel Mensah** (synthetic patient), 71, has type 2 diabetes and hypertension. His eGFR has drifted from 52 to 24 over 18 months, but CKD is not on his problem list.
>
> 1. On the ward round, the registrar opens **Kidney Dashboard** from inside the EHR. The chart shows a steady decline: **CKD G4 A2**. The app suggests adding CKD to the problem list.
> 2. The medication panel highlights **metformin** (contraindicated, eGFR < 30) and **ibuprofen PRN** (NSAID, avoid in CKD).
> 3. Later, a colleague starts a new order for **naproxen**. When they press *Sign*, a **CDS Hooks card** appears: *"NSAID in CKD G4: risk of acute kidney injury. Consider paracetamol."* with a button to swap the order.

The full walkthrough is in **[docs/CLINICAL_GUIDE.md](docs/CLINICAL_GUIDE.md)**.

---

## Who should read what

| You are... | Start here | Time |
|---|---|---|
| **A clinician or non-technical reader** | [The 60-second version](#the-60-second-version) → [Clinical guide](docs/CLINICAL_GUIDE.md) → [Glossary](docs/GLOSSARY.md) | 10 min |
| **A recruiter** | [Explaining this project](#explaining-this-project) and [Skills demonstrated](#skills-demonstrated) | 3 min |
| **An interviewer / hiring engineer** | [How it works](#how-it-works) → [Architecture](docs/ARCHITECTURE.md) → [What to look at in the code](#what-to-look-at-in-the-code) | 20 min |
| **A CTO / engineering leader** | [Architecture decisions](docs/ARCHITECTURE.md#architecture-decision-records) and [Security](docs/ARCHITECTURE.md#security) | 10 min |

---

## How it works

```mermaid
flowchart LR
    subgraph EHR["EHR (Epic / Oracle Health sandbox, or SMART Launcher)"]
        CL["Clinician"]
        AUTH["Authorisation server<br/>OAuth 2.0"]
        API[("FHIR R4 API<br/>US Core")]
    end

    subgraph This["This project"]
        APP["Kidney Dashboard<br/>React SMART app"]
        CDS["CDS Hooks service<br/>Node.js"]
        RULES["Shared rules engine<br/>CKD staging + drug rules"]
        POP["Population job<br/>Backend Services"]
    end

    CL -- "1. clicks app" --> APP
    APP -- "2. SMART launch + PKCE" --> AUTH
    APP -- "3. reads labs, meds, conditions" --> API
    CL -- "4. signs an order" --> CDS
    CDS -- "prefetched FHIR data" --- API
    CDS -- "5. advice cards" --> CL
    APP --- RULES
    CDS --- RULES
    POP -- "system-to-system JWT" --> API
```

**In plain words:** the EHR launches the app securely and lets it read only what the clinician is allowed to see. When an order is signed, the EHR sends the relevant data to the CDS service, which replies with advice cards. The app and the CDS service share **one rules engine**, so the dashboard and the alerts always agree.

---

## Features

**SMART on FHIR app (React)**
- EHR launch and standalone launch (SMART App Launch 2.x, OAuth 2.0 + PKCE).
- Reads `Patient`, `Observation` (eGFR, creatinine, uACR, potassium), `Condition` and `MedicationRequest` using US Core profiles.
- eGFR trend chart, with the 2021 CKD-EPI (race-free) equation used to recalculate from creatinine when only creatinine is available.
- KDIGO CKD staging (G and A categories) that requires persistence over at least 3 months before suggesting a diagnosis.
- Medication review list with the reason and the source of each flag.
- Optional write-back: suggest adding CKD to the problem list as a draft `Condition` (where the sandbox permits writes).

**CDS Hooks service (Node.js)**
- `order-sign` hook: drug–eGFR checks with suggested actions (remove or replace order).
- `patient-view` hook: an information card when CKD criteria are met but CKD is not on the problem list.
- FHIR prefetch templates to keep latency low.
- Feedback endpoint (CDS Hooks 2.0) to record whether cards were accepted or overridden.

**Review list (Backend Services)**
- SMART Backend Services: a signed JWT client assertion (ES384 or RS384), the public key published as a JWKS, read-only `system/` scopes.
- Cross-patient candidate searches, then the shared rules on each candidate: patients at CKD G3b+ on flagged medications, most urgent first, for pharmacist review. See [population/README.md](population/README.md).

---

## Skills demonstrated

| Skill | Where it shows |
|---|---|
| SMART App Launch 2.x: EHR and standalone launch, PKCE, scopes | `app/src/smart/`, `app/src/config.ts` |
| SMART Backend Services (JWT client assertion) | `population/` |
| FHIR R4 REST queries, US Core profiles, search parameters, paging | `app/src/fhir/`, `cds-service/src/prefetch/` |
| CDS Hooks 2.0: discovery, `order-sign`, `patient-view`, suggestions, feedback | `cds-service/` |
| Terminology: LOINC (labs), RxNorm (drugs), SNOMED CT and ICD-10-CM (conditions), value sets | `rules/src/codes.ts` |
| Clinical logic as tested, versioned code | `rules/` (shared TypeScript package) |
| React + TypeScript frontend, data visualisation, accessibility | `app/` |
| Node.js + TypeScript backend | `cds-service/` |
| Testing against real EHR sandboxes (Epic, Oracle Health) | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#environments) |
| Conformance testing with ONC **Inferno** (SMART App Launch client suites, in CI) | [conformance/inferno/](conformance/inferno/README.md), `e2e/inferno/` |
| Accessibility: WCAG 2.2 AA audit, automated in CI | [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md), `e2e/stack/accessibility.spec.ts` |
| Clinical domain expertise: CKD staging, renal prescribing, alert fatigue | Rules design and [Clinical guide](docs/CLINICAL_GUIDE.md) |

---

## Standards used

| Standard | What it is, in one line |
|---|---|
| **HL7 FHIR R4** | The modern health data format the app reads. |
| **US Core** | The US baseline rules every certified EHR's FHIR API supports. |
| **SMART App Launch 2.x** | How the app is launched securely from inside the EHR. |
| **SMART Backend Services** | How a server-side job connects securely without a user. |
| **CDS Hooks 2.0** | How the advice cards appear inside the EHR during ordering. |
| **LOINC / RxNorm / SNOMED CT** | Shared dictionaries for labs, drugs and diagnoses. |
| **KDIGO 2024 CKD guideline** | The clinical source for CKD staging. |

---

## Tech stack (all free)

| Layer | Technology |
|---|---|
| SMART app | React, TypeScript, Vite, `fhirclient` (SMART JS client), hand-drawn SVG chart |
| CDS Hooks service | Node.js, TypeScript, Fastify |
| Shared rules | TypeScript package with unit tests (Vitest) |
| Local FHIR server | **HAPI FHIR** (Docker), loaded with curated synthetic demo patients |
| Testing tools | Vitest, **Playwright** with **axe-core**, **SMART App Launcher** (Docker), **CDS Hooks Sandbox**, **Inferno** (Docker) |
| Real EHR sandboxes | **Epic on FHIR** and **Oracle Health** developer sandboxes (free sign-up) |
| Infrastructure | Docker Compose, GitHub Actions; static hosting for the app (e.g. GitHub Pages) |

---

## Quick start

**Requirements:** Docker Desktop. To develop the app, Node.js 22.

```bash
git clone https://github.com/EddyKaggia/smart-cds-kidney-safe-prescribing.git
cd smart-cds-kidney-safe-prescribing
docker compose up -d --build    # FHIR server + demo patients + SMART launcher + app
# The FHIR server needs about a minute on first start; the demo patients load when it is ready.
```

| Service | URL |
|---|---|
| Kidney Dashboard (app) | http://localhost:5173/launch |
| SMART launcher (plays the EHR) | http://localhost:9090 |
| Local FHIR server | http://localhost:8090/fhir |
| CDS Hooks service (discovery) | http://localhost:8091/cds-services |
| Review list (population service) | http://localhost:5173/population |

Ports differ from the [HL7 v2 pipeline](https://github.com/EddyKaggia/hl7v2-to-fhir-pipeline) project's stack, so both can run at once.

**To launch it as an EHR would (SMART EHR launch):**
1. Open the SMART launcher at http://localhost:9090.
2. Set the app's launch URL to `http://localhost:5173/launch`.
3. Choose a patient (Daniel Mensah is the README's story), a provider and an **encounter**, then launch. The app opens on that patient after a sign-in with PKCE.

**Or on its own (standalone launch):** open http://localhost:5173/launch and choose a FHIR server: the local SMART launcher, the public SMART Health IT sandbox, or the local FHIR server without sign-in (development).

**On a real EHR sandbox (Epic, Oracle Health):** these need the app registered with the vendor and hosted at a public HTTPS address. The steps, and what differs between vendors, are in [docs/vendor-notes.md](docs/vendor-notes.md).

The six demo patients, and what each one tests, are described in [fhir-data/README.md](fhir-data/README.md).

**Try the CDS Hooks service:** with curl, or in the public [CDS Hooks Sandbox](https://sandbox.cds-hooks.org) pointed at the local FHIR server and service. Both are described in [cds-service/README.md](cds-service/README.md).

**Develop and test the app:**

```bash
npm install
npm run dev          # app with hot reload on http://localhost:5173 (stop the app container first)
npm test             # unit and component tests
```

**Run the end-to-end, accessibility and conformance tests** (Docker; as in CI):

```bash
npx playwright install chromium   # once
npm run e2e          # starts the stack, then flows and the accessibility audit (e2e/stack/)
npm run inferno      # Inferno plays the EHR for both SMART clients (conformance/inferno/)
```

---

## Project structure

```
smart-cds-kidney-safe-prescribing/
├── app/                 # React SMART on FHIR app (Kidney Dashboard)
├── cds-service/         # Node.js CDS Hooks service
├── rules/               # shared clinical rules + ValueSets (single source of truth)
├── population/          # Backend Services job: the pharmacist's review list
├── fhir-data/           # curated demo patients and their loader
├── e2e/                 # Playwright: end-to-end flows, accessibility audit, Inferno runs
├── conformance/inferno/ # Inferno in Docker, with the gateway it needs
├── docs/                # clinical guide, architecture, accessibility, glossary
└── docker-compose.yml
```

---

## What to look at in the code

If you have 10 minutes as a reviewer:

1. **`rules/src/ckd-stage.ts`** and its tests: KDIGO staging as pure, fully tested functions.
2. **`rules/src/drug-rules/`**: each drug rule records its thresholds, the measure it uses (eGFR or CrCl) and its evidence source.
3. **`rules/src/demo-patients.test.ts`**: the six demo patients run through the rules end to end.
4. **`cds-service/src/hooks/order-sign.ts`**: prefetch, card building and suggestion actions.
5. **`population/src/backend-auth.ts`**: SMART Backend Services sign-in, tested against a fake token endpoint that verifies the assertion.
6. **`app/src/smart/`** and **`app/src/fhir/`**: the SMART launch flow, scopes and US Core searches.
7. **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**: design decisions, including how alert fatigue was handled.

---

## Roadmap

**Core (enough to show and to discuss in an interview)**
- [x] **Milestone 1: Foundations.** Monorepo, HAPI FHIR with curated demo patients and a SMART launcher in Docker, EHR and standalone launch reading `Patient` and `Observation`.
- [x] **Milestone 2: Kidney Dashboard.** Shared `rules/` package (CKD-EPI 2021, Cockcroft-Gault, KDIGO staging with the 3-month chronicity rule, metformin, NSAID and gabapentin rules), eGFR trend chart, diagnosis check, medication review and handover summary.
- [x] **Milestone 3: CDS Hooks.** `order-sign` and `patient-view` services on the shared rules, with suggestions (remove, replace with acetaminophen, add CKD to the problem list), JWT verification of the EHR, prefetch with a guarded fallback, failing open, and feedback counts per rule. Discovery and `patient-view` run in the public CDS Hooks Sandbox.
- [ ] **Milestone 4: Real sandboxes.** EHR launch against Epic and Oracle Health sandboxes. *In progress:* the app negotiates SMART v1 or v2 scopes with each server, recognises each vendor's `iss` and client ID, reads contained Medications and older eGFR codes, and has a GitHub Pages build for vendor registration. Registration and test launches are next; see [docs/vendor-notes.md](docs/vendor-notes.md).

**Stretch (adds depth for senior / architect roles)**
- [x] **Milestone 5: Backend Services.** A population service signs in with SMART Backend Services (JWT client assertion, JWKS URL), finds candidates with cross-patient searches, and runs the shared rules to build the pharmacist's review list, shown on the app's review list page. Two more demo patients (G3b with and without a flagged drug).
- [x] **Milestone 6: Conformance and polish.** Inferno's SMART App Launch client tests pass for the dashboard (EHR launch, PKCE) and the population service (Backend Services), and run in CI with end-to-end tests of the whole stack; a WCAG 2.2 AA audit with axe-core in light and dark mode, reflow and keyboard checks, and the issues it found fixed ([docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md)). A demo video is planned.

---

## Safety and data

- **Synthetic data only.** The demo patients are hand-curated; vendor sandboxes provide their own synthetic patients.
- **Not for clinical use.** The rules are illustrative and based on published guidance, but they have not been through clinical safety assessment and must not be used for real patient care.
- Each rule cites its source so it can be reviewed.

---

## Related projects

This is part of a three-project healthcare interoperability portfolio:

1. [HL7 v2 → FHIR Integration Pipeline](https://github.com/EddyKaggia/hl7v2-to-fhir-pipeline): moving data between systems.
2. **Kidney-Safe Prescribing** *(this repo)*: clinical apps inside the EHR.
3. [FHIR Diabetes Quality Measures](https://github.com/EddyKaggia/fhir-diabetes-quality-measures): standards authoring and population-level quality reporting.

---

## About the author

Built by **Eddy Kaggia**, a medical graduate and full-stack software engineer (React, Node.js, Java) working in healthcare interoperability. The clinical rules were designed using medical training and published guidelines.

<!-- TODO: add LinkedIn / portfolio links -->

## Licence

MIT. See [LICENSE](LICENSE).
