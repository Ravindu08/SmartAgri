#!/usr/bin/env bash
# Smoke test for the running Docker stack: goes through nginx the way a browser
# does, so it covers the proxy routes, both services and the database.
set -euo pipefail

BASE="${BASE_URL:-http://localhost}"
EMAIL="smoke-$(date +%s)@example.com"
PASSWORD="Smoke-$(date +%s)-pass"

fail() { echo "FAIL: $*" >&2; exit 1; }

echo "Waiting for $BASE/health ..."
for i in $(seq 1 40); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/health" || true)" = "200" ] && break
  [ "$i" = "40" ] && fail "backend did not become healthy within 2 minutes"
  sleep 3
done
echo "ok  backend health"

# The ML service starts after the backend and may still be loading.
for i in $(seq 1 40); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/meta" || true)" = "200" ] && break
  [ "$i" = "40" ] && fail "ML service /meta did not answer within 2 minutes"
  sleep 3
done
echo "ok  ML /meta"

code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/auth/register" \
  -H 'Content-Type: application/json' \
  -d "{\"full_name\":\"Smoke Test\",\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}")
[ "$code" = "201" ] || fail "register returned $code"
echo "ok  register"

token=$(curl -s -X POST "$BASE/auth/login" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}" \
  | sed -nE 's/.*"access_token":"([^"]+)".*/\1/p')
[ -n "$token" ] || fail "login returned no access token"
echo "ok  login"

code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/auth/me" -H "Authorization: Bearer $token")
[ "$code" = "200" ] || fail "/auth/me returned $code"
echo "ok  /auth/me"

code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/")
[ "$code" = "200" ] || fail "frontend returned $code"
echo "ok  frontend"

# ── Photos: one through each service, read back through nginx ──────────────
# A 1x1 PNG. Both services save photos into the shared "uploads" volume, and
# the site only ever reads them back through nginx's /uploads/ route.
PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
json() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)"; }

profile=$(curl -s -X PUT "$BASE/auth/me" -H "Authorization: Bearer $token" \
  -H 'Content-Type: application/json' -d "{\"profile_image\":\"$PNG\"}" | json 'd.get("profile_image") or ""')
case "$profile" in /uploads/*) ;; *) fail "profile photo was not stored as a file (got: ${profile:0:60})";; esac
echo "ok  backend photo upload -> $profile"

user_id=$(curl -s "$BASE/auth/me" -H "Authorization: Bearer $token" | json 'd["id"]')
session=$(curl -s -X POST "$BASE/cultivation" -H "Authorization: Bearer $token" \
  -H 'Content-Type: application/json' \
  -d "{\"user_id\":\"$user_id\",\"crop\":\"Tomato\",\"planting_date\":\"$(date +%F)\"}")
session_id=$(echo "$session" | json 'd["id"]') || fail "could not start a cultivation session: ${session:0:200}"
task_id=$(echo "$session" | json 'next(iter(d["tasks"].values()))["id"]')
task_photo=$(curl -s -X PUT "$BASE/cultivation/$user_id/$session_id/task/$task_id" \
  -H "Authorization: Bearer $token" -H 'Content-Type: application/json' \
  -d "{\"status\":\"done\",\"photo\":\"$PNG\"}" | json 'd.get("photo") or ""')
case "$task_photo" in /uploads/*) ;; *) fail "task photo was not stored as a file (got: ${task_photo:0:60})";; esac
echo "ok  ML photo upload -> $task_photo"

check_photos() {
  for path in "$profile" "$task_photo"; do
    type=$(curl -s -o /dev/null -w '%{http_code} %{content_type}' "$BASE$path")
    case "$type" in "200 image/"*) ;; *) fail "$1: $path returned '$type'";; esac
  done
  echo "ok  both photos readable through nginx ($1)"
}
check_photos "before recreate"

# A redeploy recreates the containers; photos must live in the volume, not in
# the container (this is how photos were once lost on every deploy).
docker compose up -d --force-recreate --no-deps backend ml >/dev/null 2>&1 \
  || fail "could not recreate the backend and ML containers"
for i in $(seq 1 40); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/health" || true)" = "200" ] \
    && [ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/meta" || true)" = "200" ] && break
  [ "$i" = "40" ] && fail "services did not come back after being recreated"
  sleep 3
done
check_photos "after recreate"

echo "Smoke test passed."
