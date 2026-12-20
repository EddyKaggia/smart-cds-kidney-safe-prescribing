# Glossary: health-tech jargon in plain language

This glossary is written for clinicians, recruiters and anyone else new to healthcare interoperability. Each entry gives a plain-language explanation and, where useful, an everyday comparison.

---

## Core ideas

| Term | Plain-language meaning |
|---|---|
| **Interoperability** | Different health systems (EHRs, labs, pharmacies, insurers) being able to exchange information *and understand it* without someone re-typing it. |
| **Integration** | The engineering work that connects two systems so data flows automatically between them. |
| **EHR / EMR** | Electronic Health Record, e.g. Epic, Oracle Health (Cerner), MEDITECH. The system clinicians chart in. |
| **Interface** | A single connection between two systems, e.g. "the lab results interface" from the lab system into the EHR. |
| **Interface / integration engine** | Software that sits in the middle of many interfaces: it receives, translates, routes and logs messages. Think of a hospital's mail sorting room. |
| **PHI** | Protected Health Information: anything that identifies a patient. **None of these projects use real PHI.** All data is synthetic (computer-generated). |

## Standards (the "languages" systems speak)

| Term | Plain-language meaning |
|---|---|
| **HL7** | Health Level Seven International, the organisation that publishes the main healthcare data standards. |
| **HL7 v2** | The oldest and still most widely used hospital messaging standard (since the late 1980s). Messages are pipe-delimited text (`PID|1||12345^^^MRN...`). Most admission, lab and scheduling feeds in hospitals today are v2. |
| **FHIR** (say "fire") | Fast Healthcare Interoperability Resources, HL7's modern standard. It uses web technology (REST APIs, JSON) so health data can be fetched like any modern app fetches data. |
| **Resource** | A single FHIR "building block" representing one thing: a `Patient`, an `Observation` (a lab value or vital sign), a `Condition` (a diagnosis), a `MedicationRequest` (a prescription). |
| **R4** | Release 4 of FHIR, the version most widely used in production and required by US regulation. |
| **Profile** | A set of extra rules on a resource for a specific purpose, e.g. "in the US, every Patient must have a gender and a name". |
| **Implementation Guide (IG)** | A published rulebook made of profiles, examples and explanations for one use case or country, e.g. US Core, or the International Patient Summary (IPS). |
| **US Core** | The US baseline FHIR IG that certified EHRs must support. It is tied to USCDI (below). |
| **USCDI** | US Core Data for Interoperability: the government-defined list of data elements (allergies, meds, labs...) that must be shareable. |
| **IPS** | International Patient Summary, a FHIR IG for a minimal cross-border patient summary. It is used widely outside the US. |
| **SMART on FHIR** | A standard way to plug an app into an EHR. The clinician clicks the app inside Epic or Cerner, it opens already knowing which patient is selected, and it reads data securely. Think of "apps on a smartphone" for the EHR. |
| **CDS Hooks** | A standard that lets an outside service show advice cards *inside* the EHR at the right moment, e.g. while a prescription is being signed. |
| **CQL** | Clinical Quality Language, a human-readable language for writing clinical logic ("patients with diabetes whose last HbA1c was > 9%"). |
| **eCQM** | Electronic Clinical Quality Measure: a quality metric (e.g. diabetes control) calculated automatically from EHR data, often reported to payers or regulators. |
| **Bulk FHIR / `$export`** | A way to download data for a whole population at once (thousands of patients) instead of one patient at a time. It is used for analytics and quality reporting. |
| **TEFCA** | The US national framework for exchanging health information between networks. It is useful background for US roles. |

## Terminologies (the "dictionaries")

Systems can share a message and still misunderstand each other if they use different codes. Terminologies fix this.

| Term | What it codes | Example |
|---|---|---|
| **LOINC** | Lab tests and clinical observations | `4548-4` = Haemoglobin A1c |
| **SNOMED CT** | Clinical findings, diagnoses, procedures | `44054006` = Type 2 diabetes mellitus |
| **RxNorm** | Medications (US) | `6809` = metformin |
| **ICD-10** | Diagnoses for billing and statistics | `E11` = Type 2 diabetes mellitus |
| **ValueSet** | A named list of codes, e.g. "all codes meaning diabetes" | |
| **ConceptMap** | A translation table between two code systems, e.g. a hospital's local lab code → LOINC | |
| **Terminology server** | A service that answers questions like "is this code valid?" or "translate this local code to LOINC". | |

## Technical terms recruiters will see

| Term | Plain-language meaning |
|---|---|
| **MLLP** | The simple network wrapper used to send HL7 v2 messages between systems. |
| **ACK / NACK** | The "received OK" / "rejected" reply a system sends after receiving an HL7 v2 message. |
| **ADT** | Admit / Discharge / Transfer: HL7 v2 messages announcing patient movements (e.g. `A01` = admission). |
| **ORU** | Observation Result: the HL7 v2 message that carries lab results. |
| **OAuth 2.0 / PKCE** | The security standard used for logins and permissions (the same family as "Sign in with Google"). SMART on FHIR is built on it. |
| **Idempotent** | Safe to repeat: sending the same message twice will not create a duplicate patient or lab result. |
| **Dead-letter queue** | A holding area for messages that failed, so nothing is silently lost and staff can fix and replay them. |
| **Docker / Docker Compose** | Tools that package software so the whole project starts with one command on any computer. |
| **CI** | Continuous Integration: automated tests that run every time the code changes. |
| **Synthea** | A free, open-source generator of realistic but fake patient records. |
| **HAPI FHIR** | The most widely used open-source FHIR server and library (Java). |
