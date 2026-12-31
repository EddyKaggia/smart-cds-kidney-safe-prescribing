#!/bin/sh
# Loads the curated demo patients into the FHIR server. Each file is a transaction of PUTs with
# fixed IDs, so loading again changes nothing: safe on every `docker compose up`.
set -eu

base="${FHIR_BASE_URL:-http://fhir:8080/fhir}"
dir="${DEMO_DATA_DIR:-/fhir-data/patients}"

echo "Waiting for $base ..."
tries=0
until curl -sf "$base/metadata" -o /dev/null; do
  tries=$((tries + 1))
  if [ "$tries" -ge 100 ]; then echo "FHIR server not ready after $tries tries" >&2; exit 1; fi
  sleep 3
done

# Practitioners first: the patients' medication orders refer to them.
for file in "$dir"/practitioners.json "$dir"/kidney-*.json; do
  status=$(curl -s -o /tmp/response.json -w '%{http_code}' -X POST "$base" \
    -H 'Content-Type: application/fhir+json' --data-binary @"$file")
  if [ "$status" != "200" ]; then
    echo "Loading $(basename "$file") failed: HTTP $status" >&2
    cat /tmp/response.json >&2
    exit 1
  fi
  echo "Loaded $(basename "$file")"
done
