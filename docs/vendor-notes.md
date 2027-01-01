# Vendor notes: Epic and Oracle Health sandboxes

How the Kidney Dashboard connects to the two largest EHR vendors' public sandboxes, and what differs between them. Facts marked **checked** were read from each sandbox's published SMART configuration (`.well-known/smart-configuration`) on 30 December 2026. Facts marked **to confirm** come from vendor documentation and have not been tested against the sandbox yet. They are updated as each launch is tried.

All sandbox patients are the vendors' own test patients. No real patient data is used.

---

## At a glance

| | SMART Health IT sandbox | Epic sandbox | Oracle Health sandbox (provider) |
|---|---|---|---|
| FHIR base URL | `https://launch.smarthealthit.org/v/r4/fhir` | `https://fhir.epic.com/interconnect-fhir-oauth/api/FHIR/R4` | `https://fhir-ehr-code.cerner.com/r4/ec2458f2-1e24-41c8-b71b-0e701af7583d` |
| Registration | None: any client ID works | Required, at fhir.epic.com | Required, in the Code Console (needs a CernerCare account) |
| PKCE (S256) | Yes | Yes (**checked**) | Yes (**checked**) |
| Public clients | Yes | Yes (**checked**) | Yes (**checked**) |
| SMART v1 and v2 scopes | Both | Both (**checked**: `permission-v1`, `permission-v2`) | Both (**checked**) |
| Resource scopes listed | Wildcards only (`patient/*.*`, **checked**) | None: set at registration (**checked**) | v1 `.read`; v2 `.crus`, not `.rs` (**checked**) |
| Scope syntax the app uses | v2 (`.rs`) | v1 (`.read`), configurable | v1 (`.read`) |

The SMART sandbox (and the local launcher, the same software) refuses a standalone launch at its plain FHIR URL ("Invalid launch options"). It reads a standalone launch's options from a `sim` segment in the URL (`/v/r4/sim/<options>/fhir`), so the app starts standalone launches there, and recognises EHR launches by the plain URL (`smartLauncherStandaloneUrl` in `app/src/config.ts`). **Checked** on 1 January 2027, against both.

---

## Scopes: why the app negotiates them

The app asks for read access to four resource types, and nothing else (ADR-004). The scope syntax is where vendors differ most:

- **SMART v2** writes read-and-search as `patient/Observation.rs`.
- **SMART v1** writes it as `patient/Observation.read`.

Oracle Health's provider sandbox lists `patient/Observation.read` (v1) and `patient/Observation.crus` (v2), but not `patient/Observation.rs`. Its patient-facing tenant lists `.rs` for Patient, Condition and MedicationRequest, but Observation only as `.read` and `.s`. Epic lists no resource scopes at all; they are chosen when the app is registered.

So at launch the app reads the server's `scopes_supported` and picks the syntax it lists for **all four** resources (`app/src/smart/scopes.ts`). When the server lists neither, as Epic does, the app uses that server's setting in `app/src/config.ts`: v1 for Epic unless `VITE_EPIC_SCOPE_VERSION=v2` is set to match the registration. Unknown EHRs default to v2. Requesting an unlisted scope typically gets it silently dropped, which would show up later as "no results" rather than an error, so getting this right matters.

---

## The hosted app (needed for both vendors)

Vendor sandboxes need a public HTTPS launch URL and redirect URL that match the registration exactly. The `Pages` workflow (`.github/workflows/pages.yml`) publishes the static app to GitHub Pages:

| Registration field | Value |
|---|---|
| Launch URL (EHR launch) | `https://eddykaggia.github.io/smart-cds-kidney-safe-prescribing/launch.html` |
| Redirect URL | `https://eddykaggia.github.io/smart-cds-kidney-safe-prescribing/index.html` |

To turn it on: in the repository's **Settings > Pages**, set the source to **GitHub Actions**, then add the repository variable `DEPLOY_PAGES` = `true`. After registering, add the client IDs as repository variables `VITE_EPIC_CLIENT_ID` and `VITE_ORACLE_CLIENT_ID`, and run the workflow again. Client IDs are public identifiers, not secrets: the app is a public client and uses PKCE instead of a client secret.

The hosted copy contains no data and no backend. A vendor sandbox appears on its standalone launch page only once its client ID is set. The local servers are hidden there, because a hosted page cannot reach the Docker stack on your machine.

---

## Epic

### Register

1. Sign up at [fhir.epic.com](https://fhir.epic.com) and choose **Build Apps > Create**.
2. **Application audience:** Clinicians or Administrative Users (provider-facing).
3. **Incoming APIs:** the R4 *read* and *search* APIs for Patient, Observation (labs and vitals), Condition (problems) and MedicationRequest. No write APIs.
4. **SMART on FHIR version:** R4. If asked for the SMART scope version, note the choice and set `VITE_EPIC_SCOPE_VERSION` to match.
5. **Redirect URI** and **Endpoint URI (launch URL):** the values in the table above.
6. **Confidential client:** no (public client with PKCE).
7. Save, then copy the **Non-Production Client ID** into `VITE_EPIC_CLIENT_ID`.

**To confirm:** how long a new client ID takes to start working in the sandbox.

### Launch

- **Standalone:** open the hosted launch page, choose **Epic sandbox**, sign in as an Epic test user, and pick a patient.
- **EHR launch:** Epic's documentation describes a launch test harness for registered apps. **To confirm.**

### Known differences (from Epic's documentation, to confirm)

- Test patients include Cadence, Anna; Clin Doc, Henry; Grand Central, John; Optime, Omar; and Nelson, Kyle.
- Observation searches must include a `category` or a `code` (otherwise error 59108). The app always searches by `code`, so this is met.
- The eGFR results in Epic's test patients may use older codes (MDRD or race-adjusted CKD-EPI). The rules accept them and label them as such; see `rules/src/codes.ts`.

---

## Oracle Health (Cerner Millennium)

### Register

1. Create a CernerCare account, then sign in to the [Code Console](https://code-console.cerner.com/).
2. **New app:** type **Provider**, SMART version **R4**, **public** client.
3. **Product family:** Millennium.
4. **Launch URI** and **Redirect URI:** the values in the table above. They must match exactly, trailing slash included.
5. **Scopes:** user or patient **read** scopes for Patient, Observation, Condition and MedicationRequest, plus `launch`, `openid` and `fhirUser`. Wildcard scopes are not allowed.
6. Copy the client ID into `VITE_ORACLE_CLIENT_ID`.

Registration and every later change take about **15 minutes** to take effect (from Oracle's documentation).

### Launch

- **EHR launch:** from the app's page in the Code Console, choose a sandbox patient and launch. The console opens the launch URL with `iss` and `launch`, and the app recognises the Oracle sandbox from `iss`.
- **Standalone:** offered once the client ID is set. **To confirm** whether the provider tenant shows a patient picker for a standalone launch.

### Known differences

- The authorisation request must include `aud` (the FHIR base URL). The SMART client used by the app (fhirclient) always sends it. (Oracle's documentation.)
- Access tokens last about 570 seconds. The dashboard loads everything at launch, so this is enough, but a page left open for ten minutes and then refreshed needs a new launch. (Oracle's documentation, to confirm.)
- Condition categories `problem-list-item` and `encounter-diagnosis` are supported. The app searches the problem list only. (Oracle's documentation.)
- An open, unauthenticated copy of the same sandbox data is at `https://fhir-open.cerner.com/r4/ec2458f2-1e24-41c8-b71b-0e701af7583d/`. It is useful for checking the shape of a patient's data before launching. It is not offered in the app, because it skips SMART entirely.

---

## Backend Services (the review list)

The population service (`population/`) signs in without a user, with a JWT client assertion. Both vendors' SMART configurations list `client_credentials` in `grant_types_supported` (**checked**); Oracle Health also lists RS384 and ES384 for the assertion (**checked**). Registration differs from the app's:

- **Epic:** a separate app with the **Backend Systems** audience, the public key or a JWKS URL, and the system-level read APIs. **To confirm**, including whether the sandbox allows cross-patient Observation searches by value.
- **Oracle Health:** a **system account** in the Code Console, with the public key. **To confirm.**

Generate the key with `npm run keygen -w population`; it prints the public JWKS to register. The private key stays with the service.

---

## Data differences the rules handle

| Difference | Where | How it is handled |
|---|---|---|
| eGFR reported under older or race-adjusted LOINC codes (33914-3, 48642-3, 48643-1, 88293-6, 88294-4) | Vendor sandboxes, older lab systems | Accepted; each result keeps a label naming its equation, so a race-adjusted value is visible as one |
| Creatinine reported as "blood" (38483-4) rather than "serum" | Some labs | Accepted as creatinine |
| Medication in a `contained` Medication (`medicationReference: "#med1"`) | Common in Epic and Oracle data | Its code and text are read from the contained resource |
| Medication as a reference to a separate Medication resource | Possible in both | The reference's display text is matched by ingredient name; the resource is not fetched |
| Product-level RxNorm codes and drafts without `intent` | CDS Hooks Sandbox | Matched by ingredient name; a missing intent counts as an order (Milestone 3) |

---

## Log of launches

| Date | Server | Launch | Result |
|---|---|---|---|
| 30 Dec 2026 | Local SMART launcher | EHR | Reaches sign-in with v2 scopes and PKCE S256 |
| | Epic sandbox | | Waiting for registration |
| | Oracle Health sandbox | | Waiting for registration |
