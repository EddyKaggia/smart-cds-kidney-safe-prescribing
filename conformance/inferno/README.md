# Conformance: Inferno SMART App Launch client tests

[Inferno](https://inferno-framework.github.io/) is the ONC's FHIR conformance test tool. Its **SMART App Launch test kit** (v1.0.3, pinned by commit in [docker-compose.yml](docker-compose.yml)) includes *client* suites. In these suites Inferno plays the EHR: authorisation server, token endpoint and FHIR server. It checks every request the client makes. This folder runs the STU 2.2 client suite against both of this project's SMART clients, locally and in CI:

| Client | Suite option | What Inferno checks |
|---|---|---|
| Kidney Dashboard (`app/`) | `SMART, authorization_code, public` | Registration (https launch and redirect URIs), the EHR launch, the authorisation request (PKCE S256, `state`, `aud`, scopes), the token request, and use of the token on FHIR reads |
| Population service (`population/`) | `SMART, client_credentials, confidential_asymmetric` | Registration by JWKS URL, the client assertion (signature against the JWKS, `iss`/`sub`, `aud`, `exp`, unique `jti`), the token request, and use of the token |

Both runs must pass every test: a skipped test fails the run, because a skip means the client never made the request being checked. Inferno's warnings are printed in the test log; the runs recorded so far have none. The Backend Services run also checks that the client asks for **one** token for the whole job. That check caught a real bug: parallel searches each requested their own token. See `population/src/backend-auth.ts`.

## Run it

```bash
npm ci
npx playwright install chromium   # once
npm run inferno                   # or: conformance/inferno/run.sh [--down]
```

The first run builds Inferno's image from the test kit's repository, which takes a few minutes. After that a run takes under a minute. Inferno's own UI is at http://localhost:4567 while it is running, so you can watch a session or replay one by hand.

The tests are Playwright specs in [`e2e/inferno/`](../../e2e/inferno/). Each one creates a test session through Inferno's REST API and starts the suite with inputs: the client ID, the JWKS URL or launch URL, and the FHIR data to serve. It then plays the part of the user while Inferno waits for the client:

- **EHR launch:** a browser opens Inferno's launch URL. The dashboard starts its SMART sign-in with Inferno, reads the patient, and must show Mr. Mensah's stage (G4 A2) and his contraindicated metformin.
- **Backend Services:** the test asks the population service to update its list. The service signs in with Inferno, searches, and must list Mr. Mensah as critical.

The FHIR data comes from the curated demo patient in `fhir-data/patients/kidney-mensah.json`. Inferno's mock FHIR server answers reads by ID from one bundle and every search with another (`mensahData()` in `e2e/inferno/inferno.ts`).

## Why there is a gateway, and why HTTPS

The compose file puts a small nginx **gateway** in front of Inferno and the app. It deals with three things that only matter in a test setup:

1. **CORS preflight.** The dashboard runs in the browser, so its token request and FHIR reads send a CORS preflight (`OPTIONS`). Inferno answers `OPTIONS` with 405. A real EHR answers it. The gateway answers preflights and passes every other request through unchanged. It does not touch what Inferno checks.
2. **HTTPS.** The suite requires https launch and redirect URIs, as SMART does outside `localhost`. The gateway serves the app at `https://localhost:5443` with a throwaway self-signed certificate. `run.sh` creates the certificate in `.tls/`, which is not committed, and the browser in the test accepts it.
3. **One host name for browser and containers.** Inferno gives out URLs based on `INFERNO_HOST` (`http://localhost:4567`). The browser reaches that through the published port. The population service shares the gateway's network namespace (`network_mode: service:gateway`), so `localhost:4567` works for it too.

The app under test is built with `VITE_CSP_CONNECT_SRC=http://localhost:4567`, so its Content-Security-Policy allows Inferno instead of the local stack (see `app/vite.config.ts`). The population service runs with `POP_RUN_ON_START=false` and is restarted before each run. This ensures its token request happens inside the Inferno session, where it is checked, not in an earlier one.

## Not covered

- **Standalone launch** and the **confidential symmetric** client type. The dashboard is a public client and the population service uses asymmetric keys, so these options do not apply.
- **Inferno's server suites** (SMART App Launch server, US Core server). They test an EHR, not an app.
- **FHIR validation.** The validator service is not run (its URLs point at `validator.invalid`). The client suites check the client's requests, not the resources the mock server returns.
- **Refresh tokens.** The token request tests would also check refresh requests, but the dashboard makes none: it does not ask for `offline_access`.
