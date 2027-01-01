#!/bin/sh
# Runs the Inferno SMART client tests against this project's clients. Locally and in CI.
#   conformance/inferno/run.sh            # start Inferno, run the tests, leave it running
#   conformance/inferno/run.sh --down     # ... then stop everything
set -eu
cd "$(dirname "$0")"

# A throwaway certificate for https://localhost:5443, where the gateway serves the app under
# test (SMART requires https launch and redirect URLs). Never used for anything else.
if [ ! -f .tls/localhost.crt ]; then
  mkdir -p .tls
  openssl req -x509 -newkey rsa:2048 -nodes -days 7 -subj /CN=localhost \
    -addext subjectAltName=DNS:localhost -keyout .tls/localhost.key -out .tls/localhost.crt 2>/dev/null
  chmod 644 .tls/localhost.key   # read by nginx in the container; local test certificate only
fi

docker compose build --quiet
docker compose up -d --wait inferno redis gateway population app
docker compose up -d worker
# A fresh client: a token left from an earlier run would mean no token request for Inferno to check.
docker compose restart population >/dev/null

echo "Waiting for Inferno ..."
tries=0
until curl -sf http://localhost:4567/api/test_suites -o /dev/null; do
  tries=$((tries + 1))
  if [ "$tries" -ge 60 ]; then echo "Inferno did not start" >&2; docker compose logs inferno | tail -40 >&2; exit 1; fi
  sleep 3
done
until curl -sf http://127.0.0.1:8096/healthz -o /dev/null; do sleep 1; done

status=0
(cd ../.. && npx playwright test -c e2e/playwright.config.ts --project=inferno) || status=$?

if [ "${1:-}" = "--down" ]; then docker compose down -v; fi
exit "$status"
