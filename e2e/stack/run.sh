#!/bin/sh
# Starts the local stack (docker-compose.yml) and runs the end-to-end and accessibility tests.
#   e2e/stack/run.sh            # start the stack, run the tests, leave it running
#   e2e/stack/run.sh --down     # ... then stop everything
set -eu
cd "$(dirname "$0")/../.."

# Image pulls from public registries fail now and then on CI runners: try once more.
docker compose up -d --build --wait fhir launcher app cds-service \
  || { echo "Retrying docker compose up ..."; sleep 10; docker compose up -d --build --wait fhir launcher app cds-service; }
# The population service starts once the loader has put the demo patients in (depends_on).
docker compose up -d population

wait_for() {
  tries=0
  until curl -sf "$1" -o /dev/null; do
    tries=$((tries + 1))
    if [ "$tries" -ge 100 ]; then echo "$1 did not answer" >&2; docker compose ps >&2; docker compose logs --tail 40 >&2; exit 1; fi
    sleep 3
  done
}
echo "Waiting for the stack ..."
wait_for "http://localhost:8090/fhir/Patient/kidney-mensah"
wait_for "http://localhost:9090/v/r4/fhir/metadata"
wait_for "http://localhost:5173/launch.html"
wait_for "http://localhost:8091/cds-services"
wait_for "http://localhost:8092/healthz"

status=0
npx playwright test -c e2e/playwright.config.ts --project=stack || status=$?

if [ "${1:-}" = "--down" ]; then docker compose down -v; fi
exit "$status"
