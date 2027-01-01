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
- Pure functions with no I/O, in four steps:
  1. `factsFromFhir({ patient, observations, conditions, medicationRequests })` turns FHIR R4 resources into `KidneyFacts`: each result in one unit (creatinine mg/dL, uACR mg/g, weight kg), oldest first; only final results; active prescriptions and active problem-list entries. Unknown units and values with a comparator (`<15`) are left out rather than guessed.
  2. `assessCkd(facts)` builds the eGFR series (adding CKD-EPI 2021 values for creatinine on days with no reported eGFR), stages G and A from the latest results, and applies the **chronicity rule**: CKD only when eGFR < 60 or uACR ≥ 30 mg/g has persisted, unbroken, for more than 90 days. Otherwise it is "unconfirmed" (possible AKI) or "no CKD". It also finds CKD on the problem list.
  3. `reviewMedications(facts, assessment, today)` runs each active medication through the drug rules, most severe first.
  4. `plainLanguageSummary(assessment, reviews)` writes the handover sentences.
- The same code runs in the browser and in Node, so the CDS Hooks service (Milestone 3) calls the same functions on its prefetched resources.
- Each drug rule declares `id`, `ingredients` (RxNorm ingredient codes, from `codes.ts`), `source` (citation), and an `evaluate` function returning findings with a severity (`critical`, `warning`, `info`, `ok`), a one-line summary with the patient's own value and threshold, a detail, and the `basis` it used (`eGFR`, `CrCl` or the medication list). Rules: metformin (eGFR), NSAIDs (eGFR, recent drop, "triple whammy"), gabapentin (Cockcroft-Gault CrCl).
- Covered by table-driven unit tests at the boundaries (eGFR exactly 30, 45, 60; 90 days exactly), unit conversions, the FHIR mapping, and the six demo patients end to end.

### `app/`: SMART on FHIR app
- `fhirclient` handles the launch (`launch.html`) and the redirect back (`index.html`), PKCE and the token.
- Components depend on a small `FhirSource` interface (read, search with paging up to 20 pages), not on `fhirclient`, so they are tested with plain objects.
- Four searches in parallel (US Core search parameters):
  - `Patient/{id}`
  - `Observation?patient={id}&code={every LOINC code in rules/src/codes.ts}&_sort=-date&_count=100`
  - `Condition?patient={id}&category=problem-list-item&_count=100`
  - `MedicationRequest?patient={id}&status=active&_count=100`
- The patient and results are required. The problem list and medications may fail on their own (for example a scope the EHR did not grant): that panel says so and the rest still shows. Without the problem list, the app does not claim that CKD is missing from it.
- Reads `medicationCodeableConcept`. For `medicationReference` it shows the reference's display text, with no rule applied.
- Accessible chart: SVG with a title and a text description, KDIGO bands labelled as well as coloured, each point a keyboard-focusable link to its row in the results table, which is the chart's text alternative. See ADR-007.

### `cds-service/`: CDS Hooks 2.0
Fastify on Node.js, bundled with esbuild (rules included) into one file. Details and configuration: [cds-service/README.md](../cds-service/README.md).
- `GET /cds-services` (discovery) advertises `kidney-order-sign` and `kidney-patient-view`. Their prefetch templates are the app's own searches (`rules/src/searches.ts`) with the `{{context.patientId}}` token:
  ```json
  {
    "patient": "Patient/{{context.patientId}}",
    "labs": "Observation?patient={{context.patientId}}&code=<every LOINC code the rules use>&_sort=-date&_count=100",
    "conditions": "Condition?patient={{context.patientId}}&category=problem-list-item&_count=100",
    "medications": "MedicationRequest?patient={{context.patientId}}&status=active&_count=100"
  }
  ```
- **Trust:** each call's JWT is verified (issuer on the trusted list, signature from its JWKS, `aud` equal to the service URL, at most 5 minutes old, `jti` not replayed). Otherwise `401`.
- **Data:** prefetch first. A missing key is fetched from `fhirServer` with `fhirAuthorization`, but only from servers on an allowed list, and paging links are followed only on the same server (ADR-009).
- **order-sign:** reads `context.draftOrders`, reviews the medications with and without the drafts, and makes a card only for findings that the drafts add (ADR-008). Suggestions are CDS Hooks 2.0 actions: `delete` with `resourceId: ["MedicationRequest/{id}"]`, and `create` of an acetaminophen order for an NSAID.
- **patient-view:** one information card when CKD criteria are met but CKD is not on the problem list, with a `create` action for a `Condition` (SNOMED CT code for the G stage, category `problem-list-item`).
- **Fail open:** any error, or no answer within the time budget, returns `{ "cards": [] }`.
- `POST /cds-services/{id}/feedback` counts accepted and overridden cards per rule, with the override reason code (no free text, which could hold patient data). `GET /feedback-summary` shows the counts. Kept in memory: a deployment would send them to its metrics system.

### `population/`: SMART Backend Services
- Signs a JWT client assertion (ES384 by default, or RS384) and requests read-only `system/Patient.rs system/Observation.rs system/Condition.rs system/MedicationRequest.rs`. Publishes its public key at `/.well-known/jwks.json`, the JWKS URL it is registered with (ADR-011). The private key comes from a file (`npm run keygen`); a throwaway key is generated for local development only.
- **Candidates:** cross-patient searches for a reported eGFR below 45, or a creatinine above 1.0 mg/dL (88 µmol/L) for labs that report no eGFR, returning only `subject`. **Then** each candidate's full data goes through `populationEntry` in `rules/`: latest eGFR in G3b or worse, and a medication the rules flag as critical or warning. Old low values (a recovered AKI) are cleared here.
- A few patients at a time; a patient whose data cannot be read is counted, not named. Logs hold counts only.
- Serves the latest list to the app's review list page (`app/population.html`); updates on a schedule or on request.
- Bulk `$export` would suit a large population (one asynchronous export instead of per-patient searches). It is not used yet: searches work on every server, and the candidate searches keep the per-patient work small.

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
**Decision.** The app requests `launch openid fhirUser` and read access to four resource types: `patient/Patient.rs patient/Observation.rs patient/Condition.rs patient/MedicationRequest.rs` in SMART v2 syntax, or `.read` in v1 where the server needs it (ADR-010). It requests `patient/Condition.c` only when write-back is enabled.
**Consequences.** It passes the sandboxes' scope review and shows awareness of SMART v2 granular scopes. It degrades gracefully if write scope is refused.

### ADR-005: Static hosting for the app
**Decision.** The SMART app is a static SPA (it can be hosted on GitHub Pages) with no backend-for-frontend.
**Consequences.** Free to host. Tokens are kept in `sessionStorage` by the SMART client: per browser tab and cleared when the tab closes, never `localStorage`. They cannot be held in memory only, because the authorisation redirect reloads the page. A production version would consider a backend-for-frontend, so tokens never reach the browser.

### ADR-006: Curated demo patients instead of generated ones
**Context.** Synthea generates realistic populations, but each patient's kidney story is random, and tests need to know exactly what a patient shows (an eGFR crossing 30, an AKI that recovers).
**Decision.** Six hand-curated patients, one per behaviour to test, with creatinine solved from eGFR by CKD-EPI 2021 so the two always agree. See [fhir-data/README.md](../fhir-data/README.md).
**Consequences.** Demos and tests are predictable and reviewable. Synthea remains an option for load testing the population view.

### ADR-007: A hand-drawn SVG chart instead of a chart library
**Context.** The dashboard needs one chart: eGFR over time with the KDIGO bands behind it. A chart library such as Recharts would be the largest dependency in the app for that one chart, and its accessibility (name, description, keyboard access to points) would need working around.
**Decision.** About 100 lines of React that draw the SVG directly, styled only by CSS classes in the app's stylesheet.
**Consequences.** No dependency, and full control of the accessible name, description and point links. A second, interactive chart (zoom, tooltips) would be the point to reconsider.

### ADR-008: order-sign shows only what the order changes
**Context.** A patient with CKD G4 who already takes an NSAID would get the same NSAID warning at every signature of any drug, which is how alert fatigue starts. But a new order can also make an existing medication unsafe: a diuretic that completes a "triple whammy" with an NSAID already taken.
**Decision.** Review the medications twice, without and with the draft orders, and make cards only for findings that appear with the drafts. Findings that need no change never make a card.
**Consequences.** A statin for Mr. Mensah raises nothing; naproxen raises a warning; lisinopril and furosemide for Mrs. Owusu raise a card about her existing naproxen. Existing problems are the dashboard's job, not the signing moment's.

### ADR-009: Fetch only from allowed FHIR servers
**Context.** CDS Hooks lets a client send `fhirServer` and a token so the service can fetch what was not prefetched. Fetching any URL a caller names would let anyone use the service to send requests inside its network.
**Decision.** Fetch only from servers on `CDS_ALLOWED_FHIR_SERVERS`, follow paging only on that server, and otherwise answer without cards.
**Consequences.** EHRs that prefetch (the norm) are unaffected. A new EHR's FHIR base URL is added to the configuration with its issuer.

### ADR-010: Negotiate the scope syntax with each server
**Context.** Vendors accept different scope syntax. Oracle Health's provider sandbox lists `patient/Observation.read` and `.crus` but not `.rs`; Epic lists no resource scopes, because they are fixed at registration. A scope the server does not recognise is usually dropped silently, which shows up later as missing data rather than an error.
**Decision.** At launch the app reads the server's `.well-known/smart-configuration` and uses v2 if it lists `.rs` for all four resources, v1 if it lists `.read` for all four, and otherwise the server's configured preference (v1 for Epic and Oracle Health, v2 elsewhere). A known EHR is recognised from the launch's `iss`, which also selects its registered client ID. See [vendor-notes.md](vendor-notes.md).
**Consequences.** One build works with every sandbox. The launch makes one extra request, for the same document fhirclient reads to find the authorisation endpoints. If the configuration cannot be read, the preference is used.

### ADR-011: The population job publishes a JWKS URL, rather than registering a fixed public key
**Context.** SMART Backend Services lets a client register either its public key or a JWKS URL. A fixed key has to be re-registered with every EHR whenever it is rotated.
**Decision.** The service serves its public key at `/.well-known/jwks.json` and is registered with that URL. Locally, the SMART launcher fetches it from the service on the Compose network to check each assertion.
**Consequences.** Keys rotate by publishing the new key alongside the old, with no change at the EHR. The JWKS URL must be reachable from the EHR's authorisation server; where it cannot be, the key printed by `npm run keygen` is registered instead.

### ADR-012: Conformance against Inferno's client suites, in CI
**Context.** The SMART launcher used for development is forgiving: for example, its FHIR proxy does not require the access token. Passing against it shows that the flow works, not that each request follows the specification.
**Decision.** Both SMART clients are tested against the ONC Inferno SMART App Launch test kit's client suites (STU 2.2), in which Inferno plays the EHR and checks each request. The test kit is pinned by commit. Playwright drives the runs through Inferno's REST API and acts as the user. Every test must pass. A gateway supplies what Inferno lacks for a browser client (CORS preflight) and what the suite requires of the app (HTTPS), without changing any request Inferno checks.
**Consequences.** Conformance is checked on every push, and the runs have already caught a bug (parallel searches each requesting a token). The CI job takes several minutes, mostly building Inferno's image. The gateway is test-only code that a real EHR does not need.

---

## Environments

| Environment | Purpose | Notes |
|---|---|---|
| **Local HAPI** | Development, CI | Curated CKD demo patients in `fhir-data/` |
| **SMART App Launcher** (Docker, in front of local HAPI) | Launch-flow testing | Simulates EHR launch, provider sign-in and patient picker. Its automatic encounter choice fails for servers with a base path, so choose an encounter |
| **CDS Hooks Sandbox** | Hook testing | Points at the local `cds-service` |
| **Epic on FHIR sandbox** | Real-vendor validation | Records vendor quirks (e.g. medication representation, category codes) |
| **Oracle Health sandbox** | Real-vendor validation | Same as above |
| **Inferno** (Docker) | Conformance | SMART App Launch client suites (STU 2.2) run in CI against both SMART clients. See [conformance/inferno/](../conformance/inferno/README.md) |

Vendor quirks are recorded in [vendor-notes.md](vendor-notes.md). The hosted copy of the app for vendor registration is published to GitHub Pages by `.github/workflows/pages.yml`. In interviews, these notes often show real hands-on experience more clearly than the code does.

---

## Security

- OAuth 2.0 Authorization Code + **PKCE** (S256, required), public client, `state` checked.
- Access tokens in `sessionStorage` (per tab, cleared on close), never `localStorage`. No PHI in logs or analytics.
- Read-only SMART v2 scopes for exactly the resources shown.
- A Content-Security-Policy in the built pages (scripts from the app only). Hosting should also send it as a header, with `frame-ancestors` for EHRs that embed the app.
- CDS service: verifies the EHR's **JWT** on every hook and feedback call as CDS Hooks 2.0 requires (trusted issuers with their JWKS URLs, audience, age, replay). `CDS_ALLOW_UNAUTHENTICATED` exists for local development only. Fetches only from allowed FHIR servers (ADR-009), and logs no patient data.
- Backend Services: private key from a file or secret store (never committed: `population/keys/` is ignored), short-lived assertions (5 minutes, unique `jti`) and tokens, `system/` scopes limited to read. Paging links are followed only on the FHIR server, so the token is sent nowhere else.
- The review list API names patients and has no sign-in of its own: locally it listens on 127.0.0.1 only, and a deployment puts it behind the organisation's sign-in.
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
| End to end | The whole Docker stack: an EHR launch from the SMART launcher to Mr. Mensah's dashboard, an `order-sign` card for naproxen, the review list | Playwright, Docker Compose (`e2e/stack/`, in CI) |
| Accessibility | axe-core with the WCAG 2.2 A and AA rules on every page, in light and dark mode; reflow at 320 px; keyboard use | Playwright + axe-core ([ACCESSIBILITY.md](ACCESSIBILITY.md)) |
| Conformance | The dashboard as a SMART public client (EHR launch, PKCE) and the population service as a Backend Services client, with Inferno playing the EHR | Inferno SMART App Launch test kit (`conformance/inferno/`, in CI) |
| Clinical review | Each rule's thresholds and citation reviewed | `rules/REVIEW.md` checklist |

---

## Known limitations

- Rules are illustrative and incomplete. There is no paediatric dosing and no dialysis-specific logic.
- CrCl calculation depends on a recent weight being available, and uses actual body weight, which overestimates clearance in obesity.
- Ingredients are found from RxNorm ingredient codes, or by ingredient name in the medication's coding display or text, which covers product-level codes ("Naproxen 500 MG Oral Tablet") and combinations. RxNorm's own relationships (RxNav) would be more complete.
- The public CDS Hooks Sandbox signs its calls, but the key URL it names returns 404, so its calls can only be accepted unverified (development mode).
- CDS feedback counts are in memory and reset on restart.
- The review list is kept in memory and rebuilt on restart. It uses searches, not Bulk `$export`, which would suit a large population better.
- The local SMART launcher checks the Backend Services assertion but its FHIR proxy does not require the token; scopes are only enforced by a real EHR.
- A `medicationReference` to a contained Medication is read; one to a separate Medication resource is not fetched, so only its display text is matched.
- Only final, amended or corrected results are used by the rules; preliminary results show in the table but are not staged.
- Sandbox data varies by vendor, and some write operations are not permitted.
- In the Inferno runs, a small gateway answers the browser's CORS preflights, which Inferno does not, and serves the app over HTTPS with a throwaway certificate (ADR-012). Inferno's mock FHIR server answers every search with the same bundle, so the conformance runs check the SMART flows, not the searches: those are covered by the unit tests and the end-to-end tests against HAPI.
- No screen reader testing yet; see [ACCESSIBILITY.md](ACCESSIBILITY.md#not-checked-yet).
