# CDS Hooks service

A [CDS Hooks 2.0](https://cds-hooks.hl7.org/2.0/) service that gives kidney-safe prescribing
advice inside the EHR. It runs the same rules package (`../rules`) as the Kidney Dashboard, so the
cards and the dashboard always agree. Node.js, TypeScript, Fastify.

**Not for clinical use.** The rules are illustrative. All demo data is synthetic.

## Services

| Service | Hook | Answers with |
|---|---|---|
| `kidney-order-sign` | `order-sign` | A card for each problem that the orders being signed **would add**: metformin at eGFR below 45, NSAIDs at eGFR below 60 or after a recent drop, a new "triple whammy", gabapentin needing a lower dose for its creatinine clearance. Suggestions: remove the order, or replace an NSAID with acetaminophen (paracetamol) |
| `kidney-patient-view` | `patient-view` | One information card when the patient meets the KDIGO definition of CKD but CKD is not on the problem list, with a suggestion to add it |

Every card has the patient's own value and the threshold, its evidence source, the rules
version, a link to open the Kidney Dashboard, and (for warnings) override reasons.

## Endpoints

| Method and path | Purpose |
|---|---|
| `GET /cds-services` | Discovery: the two services and their prefetch templates |
| `POST /cds-services/{id}` | A hook call. Answers `{ "cards": [...] }` |
| `POST /cds-services/{id}/feedback` | CDS Hooks feedback: accepted or overridden, and why |
| `GET /feedback-summary` | Counts per rule (issued, accepted, overridden, override reasons). No patient data |
| `GET /healthz` | Health and the rules version |

## How a call is answered

1. **Trust.** The EHR's JWT is verified: an issuer on the trusted list, a signature from that
   issuer's JWKS, `aud` equal to this service's URL, at most 5 minutes old, and a `jti` not seen
   before. Otherwise `401`.
2. **Data.** From the prefetch the EHR sent. Anything missing is fetched from the EHR's
   `fhirServer` with its `fhirAuthorization` token, but only if that server is on the allowed
   list (so a caller cannot make the service send requests elsewhere).
3. **Rules.** For `order-sign`, the patient's medications are reviewed with and without the draft
   orders, and only findings that the drafts add become cards.
4. **Fail open.** Any error, or no answer within the time budget, means `{ "cards": [] }`:
   decision support must never block prescribing.

Logs carry the hook instance and the number of cards, never patient data.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `8091` | Port to listen on |
| `CDS_PUBLIC_URL` | `http://localhost:8091` | Base URL EHRs call; the JWT audience is `{this}/cds-services/{id}` |
| `CDS_TRUSTED_ISSUERS` | none | JSON object, issuer → JWKS URL, e.g. `{"https://ehr.example.org":"https://ehr.example.org/.well-known/jwks.json"}` |
| `CDS_ALLOW_UNAUTHENTICATED` | `false` | **Development only.** Answer calls whose JWT is missing or does not verify (logged as a warning) |
| `CDS_ALLOWED_FHIR_SERVERS` | none | Comma-separated FHIR base URLs the service may call when prefetch is missing |
| `CDS_APP_LAUNCH_URL` | `http://localhost:5173/launch` | The Kidney Dashboard's launch URL, linked from cards |
| `CDS_FHIR_TIMEOUT_MS` | `2000` | Limit for one FHIR request |
| `CDS_HOOK_BUDGET_MS` | `3000` | Limit for a whole hook call, after which it answers with no cards |
| `CDS_CORS_ORIGINS` | `*` | Origins allowed to call from a browser (the CDS Hooks Sandbox is one) |

## Run it

With the rest of the stack: `docker compose up -d --build` from the repository root. The service
is at <http://localhost:8091/cds-services>.

For development: `npm run dev -w cds-service` (reloads on change), and `npm test -w cds-service`.

**Try a hook with curl.** No prefetch here, so the service fetches Mr. Mensah's data from the
local FHIR server itself:

```bash
curl -s -X POST http://localhost:8091/cds-services/kidney-order-sign \
  -H 'Content-Type: application/json' \
  -d '{"hook":"order-sign","hookInstance":"try-1","fhirServer":"http://fhir:8080/fhir",
       "context":{"userId":"Practitioner/kidney-dr-brooks","patientId":"kidney-mensah",
         "draftOrders":{"resourceType":"Bundle","type":"collection","entry":[{"resource":{
           "resourceType":"MedicationRequest","id":"draft-1","status":"draft","intent":"order",
           "subject":{"reference":"Patient/kidney-mensah"},
           "medicationCodeableConcept":{"text":"Naproxen 500 MG Oral Tablet"}}}]}}}'
```

The answer is a warning card, "Naproxen 500 MG Oral Tablet: Avoid: eGFR 24 (below 30)", with
the triple whammy in its detail and two suggestions.

## The public CDS Hooks Sandbox

The [CDS Hooks Sandbox](https://sandbox.cds-hooks.org) plays the EHR in a browser:

1. Start the stack. In the sandbox, open the settings (gear) menu and choose **Change FHIR
   Server**: `http://localhost:8090/fhir`. Then pick the patient **Daniel Kofi Mensah**.
2. Settings menu, **Add CDS Services**: `http://localhost:8091/cds-services`.
3. Chrome asks whether the sandbox may access devices on your local network: allow it (a public
   site calling `localhost` needs this permission).
4. **Patient View** shows the "CKD G4 A2 is not on the problem list" card. **Rx Sign** calls
   `order-sign` with the medication you choose.

The sandbox signs its calls with a JWT, but the key URL it names
(`https://sandbox.cds-hooks.org/.well-known/jwks.json`) returns 404, so its tokens cannot be
verified. The local stack sets `CDS_ALLOW_UNAUTHENTICATED=true` so that its calls are still
answered; a real deployment lists its EHRs in `CDS_TRUSTED_ISSUERS` instead.
