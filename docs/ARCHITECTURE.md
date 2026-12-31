# Architecture

*For engineers, interviewers and engineering leaders. Clinicians should read the [Clinical guide](CLINICAL_GUIDE.md) instead.*

> This document describes the target design. Sections are updated as milestones land. See the [Roadmap](../README.md#roadmap).

---

## Goals and non-goals

**Goals**
1. **Vendor-neutral.** Runs unchanged against any EHR that supports SMART App Launch 2.x, US Core and CDS Hooks.
2. **One source of clinical truth.** The dashboard, CDS cards and population view all use the same tested rules package.
3. **Fast at the point of care.** `order-sign` responses within 500 ms (p95) using prefetch.
4. **Least privilege.** Request only the SMART scopes needed.
5. **Clinically defensible.** Every rule is versioned, tested and cites its evidence.

**Non-goals**
- Hosting in production or a regulatory submission.
- Full drug–drug interaction checking (left to the EHR's own knowledge base).

---

## Components

```mermaid
flowchart TB
    subgraph Repo["Monorepo (npm workspaces)"]
        RULES["rules/<br/>pure TS: staging, drug rules, ValueSets"]
        APP["app/<br/>React SMART app"]
        CDS["cds-service/<br/>Fastify CDS Hooks"]
        POP["population/<br/>Backend Services job + admin UI"]
    end

    APP --> RULES
    CDS --> RULES
    POP --> RULES

    APP -- "SMART App Launch + FHIR reads" --> EHR[("EHR FHIR API")]
    EHR -- "hook request + prefetch" --> CDS
    POP -- "client_credentials + JWT" --> EHR
```

### `rules/`: the clinical core
- Pure functions with no I/O: `stageCkd(observations, now)`, `evaluateDrug(medication, renalContext)`.
- Inputs are plain FHIR R4 types (`@types/fhir`), so the same code runs in the browser and in Node.
- Drug rules are **data plus small predicates**. Each rule declares `id`, `version`, `appliesTo` (RxNorm ingredient ValueSet), `renalMeasure` (`eGFR` | `CrCl`), thresholds, card severity, suggestion template and `evidence` (citation + URL).
- Covered by table-driven unit tests, including boundary values (eGFR exactly 30, 45, 60) and chronicity edge cases.

### `app/`: SMART on FHIR app
- `fhirclient` handles `/launch` and `/callback`, PKCE and token refresh.
- The data layer uses React Query wrappers around FHIR searches, with `_count` paging and `Bundle.link[next]` handling.
- Queries:
  - `Observation?patient={id}&code=http://loinc.org|98979-8,http://loinc.org|2160-0,http://loinc.org|9318-7&_sort=-date`
  - `MedicationRequest?patient={id}&status=active`
  - `Condition?patient={id}&category=problem-list-item`
- Handles both `medicationCodeableConcept` and `medicationReference` (vendors differ).
- Accessible charts (WCAG 2.1 AA): table fallback and keyboard navigation.

### `cds-service/`: CDS Hooks 2.0
- `GET /cds-services` (discovery) advertises `kidney-order-sign` and `kidney-patient-view` with prefetch templates:
  ```json
  {
    "patient": "Patient/{{context.patientId}}",
    "renalLabs": "Observation?patient={{context.patientId}}&code=http://loinc.org|98979-8,http://loinc.org|2160-0&_sort=-date&_count=20",
    "weight": "Observation?patient={{context.patientId}}&code=http://loinc.org|29463-7&_sort=-date&_count=1"
  }
  ```
- Falls back to querying `fhirServer` with the supplied `fhirAuthorization` when prefetch data is missing.
- Reads draft orders from `context.draftOrders` (a Bundle of `MedicationRequest`) and returns `cards[]` with `suggestions[].actions` (delete or create).
- `POST /cds-services/{id}/feedback` stores accepted and overridden outcomes for rule tuning.

### `population/`: SMART Backend Services
- Registers a JWKS. Requests a token with a signed JWT client assertion (RS384) and `system/*.rs` scopes.
- Finds patients with eGFR < 45, then evaluates active medications through `rules/`.
- Optionally uses Bulk `$export` where the server supports it.

---

## Architecture decision records

### ADR-001: Shared rules package instead of logic duplicated in each component
**Context.** The dashboard, CDS service and population job all need the same staging and drug logic. If they drift apart, the dashboard says one thing and the alert says another, which damages clinician trust.
**Decision.** Put all clinical logic in a pure TypeScript package used by all three.
**Consequences.** One place to test, review and version. Card payloads include `rules@version` for auditability.

### ADR-002: Hand-written TypeScript rules instead of CQL (for this project)
**Context.** CQL is the HL7 standard for shareable clinical logic.
**Decision.** Use TypeScript here for speed and testability in a JS stack. CQL is demonstrated in the [Diabetes Quality Measures](https://github.com/EddyKaggia/fhir-diabetes-quality-measures) project.
**Consequences.** The rules are easy for JS engineers to read. Moving them to CQL or CPG-on-FHIR `PlanDefinition` is a documented future step.

### ADR-003: `order-sign` rather than `order-select`
**Decision.** Fire on `order-sign` by default and support `order-select` behind a flag.
**Consequences.** Fewer interruptions while the prescriber is still choosing, which helps reduce alert fatigue. The trade-off is later feedback. The dashboard covers earlier review.

### ADR-004: Least-privilege scopes
**Decision.** The app requests `launch openid fhirUser patient/Patient.rs patient/Observation.rs patient/MedicationRequest.rs patient/Condition.rs`. It requests `patient/Condition.c` only when write-back is enabled.
**Consequences.** It passes the sandboxes' scope review and shows awareness of SMART v2 granular scopes. It degrades gracefully if write scope is refused.

### ADR-005: Static hosting for the app
**Decision.** The SMART app is a static SPA (it can be hosted on GitHub Pages) with no backend-for-frontend.
**Consequences.** Free to host. Tokens are kept in `sessionStorage` by the SMART client: per browser tab and cleared when the tab closes, never `localStorage`. They cannot be held in memory only, because the authorisation redirect reloads the page. A production version would consider a backend-for-frontend, so tokens never reach the browser.

### ADR-006: Curated demo patients instead of generated ones
**Context.** Synthea generates realistic populations, but each patient's kidney story is random, and tests need to know exactly what a patient shows (an eGFR crossing 30, an AKI that recovers).
**Decision.** Four hand-curated patients, one per behaviour to test, with creatinine solved from eGFR by CKD-EPI 2021 so the two always agree. See [fhir-data/README.md](../fhir-data/README.md).
**Consequences.** Demos and tests are predictable and reviewable. Synthea remains an option for load testing the population view.

---

## Environments

| Environment | Purpose | Notes |
|---|---|---|
| **Local HAPI** | Development, CI | Curated CKD demo patients in `fhir-data/` |
| **SMART App Launcher** (Docker, in front of local HAPI) | Launch-flow testing | Simulates EHR launch, provider sign-in and patient picker. Its automatic encounter choice fails for servers with a base path, so choose an encounter |
| **CDS Hooks Sandbox** | Hook testing | Points at the local `cds-service` |
| **Epic on FHIR sandbox** | Real-vendor validation | Records vendor quirks (e.g. medication representation, category codes) |
| **Oracle Health sandbox** | Real-vendor validation | Same as above |
| **Inferno** | Conformance | SMART App Launch test kit runs in CI where possible |

Vendor quirks are recorded in `docs/vendor-notes.md`. In interviews, these notes often show real hands-on experience more clearly than the code does.

---

## Security

- OAuth 2.0 Authorization Code + **PKCE** (S256, required), public client, `state` checked.
- Access tokens in `sessionStorage` (per tab, cleared on close), never `localStorage`. No PHI in logs or analytics.
- Read-only SMART v2 scopes for exactly the resources shown.
- A Content-Security-Policy in the built pages (scripts from the app only). Hosting should also send it as a header, with `frame-ancestors` for EHRs that embed the app.
- CDS service: validates the EHR's **JWT bearer** on hook calls (issuer allow-list, `jku`/JWKS verification) as required by CDS Hooks 2.0.
- Backend Services: private key in a secret store (never committed), short-lived tokens, `system/` scopes limited to read.
- CSP headers on the SPA. Dependencies scanned in CI.

---

## Performance

- `order-sign` uses prefetched data. Target p95 < 500 ms. Hard timeout and **fail open** (no card) rather than blocking prescribing.
- The app runs searches in parallel and shows a skeleton UI. It caches per launch, never across patients.

---

## Testing strategy

| Level | What | Tooling |
|---|---|---|
| Unit | Rules, staging boundaries, CKD-EPI 2021 calculation | Vitest |
| Contract | CDS Hooks request/response against spec examples | Vitest + JSON Schema |
| Integration | App and CDS service against HAPI with the curated demo patients | Playwright, Docker Compose |
| Conformance | SMART launch, US Core reads | Inferno |
| Clinical review | Each rule's thresholds and citation reviewed | `rules/REVIEW.md` checklist |

---

## Known limitations

- Rules are illustrative and incomplete. There is no paediatric dosing and no dialysis-specific logic.
- CrCl calculation depends on a recent weight being available.
- Sandbox data varies by vendor, and some write operations are not permitted.
