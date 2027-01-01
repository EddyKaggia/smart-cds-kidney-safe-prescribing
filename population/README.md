# Population service (SMART Backend Services)

A server-side job that builds the **pharmacist's review list**: every patient whose latest eGFR is in KDIGO **G3b or worse** (below 45) and who has an active medication that the kidney rules flag as contraindicated or to review. It signs in with [SMART Backend Services](https://hl7.org/fhir/smart-app-launch/backend-services.html), with no user, and runs the same rules package (`../rules`) as the Kidney Dashboard and the CDS Hooks service. Node.js, TypeScript, Fastify.

The list is shown by the app's review list page (`app/population.html`, at http://localhost:5173/population).

**Not for clinical use.** The rules are illustrative. All demo data is synthetic.

## How it signs in

1. It reads `token_endpoint` from the FHIR server's `.well-known/smart-configuration`, and, where it lists its grant types, checks that `client_credentials` is one.
2. It signs a JWT client assertion with its **private key** (ES384 or RS384): `iss` and `sub` are the client ID, `aud` is the token endpoint, with a unique `jti` and an `exp` five minutes ahead.
3. It asks for a token with `grant_type=client_credentials` and read-only system scopes: `system/Patient.rs system/Observation.rs system/Condition.rs system/MedicationRequest.rs`.
4. The authorisation server checks the assertion against the **public key** registered for the client. This service publishes that key at `/.well-known/jwks.json`, so the key can be rotated without re-registering.
5. It keeps the token until a minute before it expires. If the FHIR server answers 401, it gets one new token and tries once more.

The private key never leaves the service and is never logged.

## How the list is built

1. **Candidates.** Cross-patient searches, returning only the patient reference (`_elements=subject`): a reported eGFR below 45, or a creatinine above 1.0 mg/dL (88 µmol/L). The creatinine search catches labs that report creatinine without an eGFR. An eGFR of 45 needs a creatinine of at least 1.04 mg/dL at any adult age up to 110, so no one is missed.
2. **Check each candidate** with the same searches as the app and the CDS service (patient, results, problem list, active prescriptions), a few at a time (`POP_CONCURRENCY`), then `populationEntry` from the rules. A low result may be old: Mrs. Owusu's acute eGFR of 28 makes her a candidate, but her latest eGFR is 76, so she is not listed.
3. **Sort** contraindications first, then by lowest eGFR.

With the curated demo patients, five are candidates and two are listed: Mr. Mensah (G4, metformin contraindicated, ibuprofen to avoid) and Mrs. Chen (G3b, metformin to review). Mr. Keane is G3b but takes nothing the rules flag, so he is not listed.

A patient whose data cannot be read is counted in `failed`, not named. The logs hold counts only, never patient data.

## Endpoints

| Method and path | What it does |
|---|---|
| `GET /.well-known/jwks.json` | The public signing key, for the authorisation server |
| `GET /api/review-list` | The latest list, and the job's status (`running`, last error) |
| `POST /api/review-list/run` | Start an update (202). One run at a time |
| `GET /healthz` | Liveness |

The list names patients, so this API belongs on an internal network, behind the organisation's sign-in. Locally it is published on 127.0.0.1 only.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `POP_FHIR_BASE_URL` | | The FHIR server to read |
| `POP_SMART_LAUNCHER_URL` | | Instead of the above, for the local SMART launcher: builds its registration URL (below) |
| `POP_JWKS_URL` | `http://localhost:8092/.well-known/jwks.json` | Where the launcher fetches this service's public key |
| `POP_CLIENT_ID` | `kidney-population` | The client ID from registration |
| `POP_SCOPES` | the four `system/*.rs` scopes | Scopes to request |
| `POP_PRIVATE_KEY_FILE` | | The private JWK from `npm run keygen` |
| `POP_DEV_GENERATE_KEY` | `false` | Generate a throwaway key at startup. Local development only |
| `POP_REFRESH_MINUTES` | `0` | Update every so many minutes (0: at startup and on request only) |
| `POP_RUN_ON_START` | `true` | Build the list at startup. The Inferno conformance run turns this off, so that the token request happens inside the test session |
| `POP_CONCURRENCY` | `4` | Patients checked at once |
| `POP_FHIR_TIMEOUT_MS` | `10000` | Time limit for one request |
| `POP_CORS_ORIGINS` | none | Origins allowed to call the API (the review list page) |
| `PORT` | `8092` | |

## Run it

With Docker Compose (from the repository root), it starts with the rest of the stack. It waits for the demo patients to load, then builds the first list:

```bash
docker compose up -d --build
curl -s http://localhost:8092/api/review-list
```

**The local SMART launcher as the authorisation server.** The launcher has no registration form for Backend Services. Instead, the client's registration (client ID, JWKS URL, client type) is encoded in a segment of its FHIR URL (`src/launcher.ts`), and it fetches the public key from the JWKS URL to check each assertion. It does check them: an assertion signed with a key that is not in the JWKS is refused ("None of the keys found in the JWKS have kid equal to …"). Its FHIR proxy, however, does not require the token, so a real EHR is where the scopes are enforced.

**A real EHR.** Generate a key pair, register the client with the EHR (client ID, and the public key or this service's JWKS URL), then run with the key file:

```bash
npm run keygen -w population -- keys/population-key.json     # writes the private key, prints the public JWKS
POP_FHIR_BASE_URL=https://ehr.example/fhir POP_CLIENT_ID=... POP_PRIVATE_KEY_FILE=keys/population-key.json npm run dev -w population
```

`population/keys/` is in `.gitignore`. In a deployment the key comes from a secret store.

## Tests

```bash
npm test -w population
```

The tests run the whole job against a fake EHR, in memory: a token endpoint that verifies the client assertion as SMART requires (signature against the registered key, `iss`, `sub`, `aud`, `jti` replay, lifetime), and FHIR search over the six demo patients, with paging.

The same job also runs against Inferno's SMART Backend Services client tests, which check the assertion and the token request independently of this code. See [conformance/inferno/](../conformance/inferno/README.md).
