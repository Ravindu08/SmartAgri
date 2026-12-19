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

login=$(curl -s -i -X POST "$BASE/auth/login" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}" | tr -d '\r')
token=$(echo "$login" | sed -nE 's/.*"access_token":"([^"]+)".*/\1/p')
[ -n "$token" ] || fail "login returned no access token"
echo "$login" | grep -q '"refresh_token"' && fail "login put the refresh token in the response body"
cookie_line=$(echo "$login" | grep -i '^set-cookie: smartagri_rt=') || fail "login set no refresh cookie"
for flag in httponly secure samesite=lax path=/auth; do
  echo "$cookie_line" | grep -qi "$flag" || fail "refresh cookie lacks $flag: $cookie_line"
done
refresh_cookie=$(echo "$cookie_line" | sed -E 's/^[^=]*=([^;]*).*/\1/')
echo "ok  login (refresh token only in an httpOnly cookie)"

# Refresh and logout through nginx, the way the page does: cookie plus the CSRF header.
CSRF='X-Requested-With: smartagri'
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/auth/refresh" -H "Cookie: smartagri_rt=$refresh_cookie")
[ "$code" = "403" ] || fail "refresh without the CSRF header returned $code (wanted 403)"
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/auth/refresh" -H "$CSRF" -H "Cookie: smartagri_rt=$refresh_cookie")
[ "$code" = "200" ] || fail "refresh returned $code"
echo "ok  refresh (needs the CSRF header)"

code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/auth/me" -H "Authorization: Bearer $token")
[ "$code" = "200" ] || fail "/auth/me returned $code"
echo "ok  /auth/me"

code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/")
[ "$code" = "200" ] || fail "frontend returned $code"

# One add_header inside a location would silently drop all of these.
headers=$(curl -sI "$BASE/" | tr -d '\r')
for name in Content-Security-Policy X-Content-Type-Options X-Frame-Options Referrer-Policy \
  Cross-Origin-Opener-Policy Cross-Origin-Resource-Policy Permissions-Policy; do
  echo "$headers" | grep -qi "^$name:" || fail "frontend response lacks the $name header"
done
# Enforced, not report-only, and still reporting to the backend. A 404 page must carry it too.
echo "$headers" | grep -qi '^Content-Security-Policy-Report-Only:' && fail "the Content-Security-Policy is still report-only"
for path in / /no-such-page; do
  policy=$(curl -sI "$BASE$path" | tr -d '\r' | grep -i '^Content-Security-Policy:' || true)
  for part in "default-src 'self'" "frame-ancestors 'self'" "report-uri /api/csp-report"; do
    echo "$policy" | grep -qF "$part" || fail "$path: the Content-Security-Policy lacks $part"
  done
done
echo "ok  frontend"

# After a deploy, an index.html kept by the browser asks for bundles that are gone.
for path in / /about; do
  curl -sI "$BASE$path" | grep -qi '^Cache-Control: no-cache' || fail "$path may be reused without asking again"
done
code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/assets/gone-after-deploy.js")
[ "$code" = "404" ] || fail "a missing bundle returned $code (wanted 404)"
echo "ok  index.html is rechecked, a missing bundle is a 404"

code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/csp-report"   -H 'Content-Type: application/csp-report' -d '{"csp-report":{"effective-directive":"img-src"}}')
[ "$code" = "204" ] || fail "the CSP report endpoint returned $code"
# A 204 alone would pass with the backend's logging switched off, which happened once.
for i in $(seq 1 15); do
  docker compose logs --no-color backend 2>/dev/null | grep -qF "CSP violation: rule=img-src" && break
  [ "$i" = "15" ] && fail "the CSP report never reached the backend log"
  sleep 2
done
echo "ok  CSP report logged"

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

# E-mail goes through Redis to the worker. EMAIL_ENABLED=false here, so the
# worker prints it instead of sending, and its log shows that it arrived.
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/auth/forgot-password" \
  -H 'Content-Type: application/json' -d "{\"email\":\"$EMAIL\"}")
[ "$code" = "200" ] || fail "forgot-password returned $code"
for i in $(seq 1 30); do
  docker compose logs --no-color worker 2>/dev/null | grep -qF "$EMAIL" && break
  [ "$i" = "30" ] && fail "the worker did not handle the password-reset e-mail within a minute"
  sleep 2
done
echo "ok  e-mail went through the queue"

# Forget earlier runs, so the history check below cannot pass on old rows.
sql() { docker compose exec -T db psql -U postgres -d smartagri -v ON_ERROR_STOP=1 -tAc "$1" | tr -d '\r'; }
sql "DELETE FROM job_runs" >/dev/null || fail "could not clear the job history"

# The scheduled job: send it by hand rather than wait for the hour. It proves the
# worker reaches the database.
docker compose logs --no-color beat 2>/dev/null | grep -q "beat: Starting" \
  || fail "the scheduler is not running (the beat service)"
[ "$(docker compose ps --status running --services | grep -c '^beat$')" = "1" ] \
  || fail "the beat service is not running"
docker compose exec -T worker celery -A app.core.celery_app:celery_app call orders.expire_stale >/dev/null \
  || fail "could not queue the order expiry job"
for i in $(seq 1 30); do
  docker compose logs --no-color worker 2>/dev/null | grep -q "Expired [0-9]* stale order" && break
  [ "$i" = "30" ] && fail "the order expiry job did not finish within a minute"
  sleep 2
done
echo "ok  order expiry job ran"
code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/health/jobs")
[ "$code" = "200" ] || fail "/health/jobs after a run returned $code (wanted 200)"
echo "ok  /health/jobs follows the job history"

# The alert jobs load and run in the worker, which has no SECRET_KEY.
for job in expiring_orders task_reminders trader_digest; do
  docker compose exec -T worker celery -A app.core.celery_app:celery_app call "alerts.$job" >/dev/null \
    || fail "could not queue the $job job"
done
for line in "expiring-order warning" "task reminder" "weekly summary"; do
  for i in $(seq 1 30); do
    docker compose logs --no-color worker 2>/dev/null | grep -q "Sent [0-9]* $line" && break
    [ "$i" = "30" ] && fail "the worker did not finish the job that sends: $line"
    sleep 2
  done
done
echo "ok  alert jobs ran in the worker"

# The admin Jobs page reads this history, which the worker writes.
for i in $(seq 1 15); do
  recorded=$(sql "SELECT count(*) FROM job_runs WHERE ok AND job IN \
    ('orders.expire_stale','alerts.expiring_orders','alerts.task_reminders','alerts.trader_digest')")
  [ "$recorded" = "4" ] && break
  [ "$i" = "15" ] && fail "the worker recorded $recorded of the 4 job runs"
  sleep 2
done
code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/admin/jobs")
[ "$code" = "401" ] || fail "the jobs list without a sign-in returned $code (wanted 401)"
echo "ok  job runs are recorded"

# Live updates: a real socket through nginx, told by the worker (through Redis)
# that a job finished. Only admins hear that, so this signs in as the admin.
[ -n "${ADMIN_EMAIL:-}" ] && [ -n "${ADMIN_PASSWORD:-}" ] || fail "set ADMIN_EMAIL and ADMIN_PASSWORD"
admin_token=$(curl -s -X POST "$BASE/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}" | json 'd.get("access_token") or ""')
[ -n "$admin_token" ] || fail "the admin could not sign in"
ticket=$(curl -s -X POST "$BASE/api/ws-ticket" -H "Authorization: Bearer $admin_token" | json 'd.get("ticket") or ""')
[ -n "$ticket" ] || fail "no socket ticket"
live_log=$(mktemp)
docker compose exec -T -e TICKET="$ticket" backend python -u - >"$live_log" 2>&1 <<'PY' &
import asyncio, json, os

from websockets.asyncio.client import connect
from websockets.exceptions import InvalidStatus


async def main():
    try:
        async with connect("ws://frontend/ws", origin="http://evil.example"):
            raise SystemExit("another site's page opened the socket")
    except InvalidStatus:
        print("REFUSED")
    async with connect("ws://frontend/ws", origin="http://frontend") as ws:
        await ws.send(json.dumps({"ticket": os.environ["TICKET"]}))
        async with asyncio.timeout(60):
            async for text in ws:
                kind = json.loads(text)["type"]
                print(kind.upper(), flush=True)
                if kind == "job.finished":
                    return


asyncio.run(main())
PY
live_pid=$!
for i in $(seq 1 20); do
  grep -q "^READY" "$live_log" && break
  [ "$i" = "20" ] && fail "the live socket did not open through nginx: $(tail -n 3 "$live_log")"
  sleep 1
done
docker compose exec -T worker celery -A app.core.celery_app:celery_app call orders.expire_stale >/dev/null \
  || fail "could not queue the job the socket waits for"
wait "$live_pid" || fail "the live socket failed: $(tail -n 3 "$live_log")"
grep -q "^REFUSED" "$live_log" || fail "the foreign origin was not tried"
grep -q "^JOB.FINISHED" "$live_log" || fail "the worker's signal never reached the socket"
rm -f "$live_log"
echo "ok  live updates reach a socket through nginx"

# Rate limits and predictions must really be in Redis, not each process's memory.
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/predict/full" -H 'Content-Type: application/json' -d '{
  "Soil_Type":"Clay Loam","Agro_Zone":"Dry Zone","Irrigation":"Irrigated","Season":"Maha",
  "N":90,"P":40,"K":40,"Temperature":28,"Rainfall":900,"pH":6.4,"Humidity":75}')
[ "$code" = "200" ] || fail "predict returned $code"
redis_keys=$(docker compose exec -T redis redis-cli --scan)
echo "$redis_keys" | grep -q "LIMITS" || fail "no rate-limit counter in Redis"
echo "$redis_keys" | grep -q "smartagri:cache:.*:prediction:" || fail "no cached prediction in Redis"
echo "ok  rate limits and prediction cache are in Redis"

# Signing out ends the sign-in on the server; the cookie stops working.
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/auth/logout" -H "$CSRF" -H "Cookie: smartagri_rt=$refresh_cookie")
[ "$code" = "204" ] || fail "logout returned $code"
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/auth/refresh" -H "$CSRF" -H "Cookie: smartagri_rt=$refresh_cookie")
[ "$code" = "401" ] || fail "the refresh cookie still worked after logout (got $code)"
echo "ok  logout ends the refresh cookie"

# Delete the account: asked for through the API, then the nightly job is sent by
# hand once the 7 days are made to be over. The worker must be able to remove
# photos that backend and ml wrote.
code=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE "$BASE/auth/me" -H "Authorization: Bearer $token")
[ "$code" = "200" ] || fail "asking to delete the account returned $code"
check_photos "during the 7 days"
docker compose exec -T db psql -U postgres -d smartagri -v ON_ERROR_STOP=1 -q -c \
  "UPDATE users SET deletion_requested_at = now() - interval '8 days' WHERE id = $user_id" \
  || fail "could not back-date the deletion request"
docker compose exec -T worker celery -A app.core.celery_app:celery_app call accounts.cleanup >/dev/null \
  || fail "could not queue the clean-up job"
for i in $(seq 1 30); do
  docker compose logs --no-color worker 2>/dev/null | grep -q "Clean-up: .*'deleted_accounts': 1" && break
  [ "$i" = "30" ] && fail "the clean-up job did not delete the account within a minute"
  sleep 2
done
for path in "$profile" "$task_photo"; do
  code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE$path")
  [ "$code" = "404" ] || fail "$path of a deleted account still returns $code"
done
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/auth/login" \
  -H 'Content-Type: application/json' -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}")
[ "$code" = "401" ] || fail "a deleted account can still sign in (got $code)"
echo "ok  account deletion removed the account and its photos"

# ── Observability ──────────────────────────────────────────────────────────
# One request ID in nginx's line and the service's, and no query string in either.
# Both are checked: a missing line would otherwise "hold no secret".
traced() { # path, service
  rid=$(curl -s -D - -o /dev/null "$BASE$1?token=smoke-secret-value" | tr -d '\r' \
    | sed -nE 's/^[Xx]-[Rr]equest-[Ii][Dd]: ([a-f0-9]{32})$/\1/p' | head -1)
  [ -n "$rid" ] || fail "$1 returned no request id"
  for service in frontend "$2"; do
    for i in $(seq 1 15); do
      docker compose logs --no-color "$service" 2>/dev/null | grep -q "\"request_id\": *\"$rid\"" && break
      [ "$i" = "15" ] && fail "request $rid for $1 is not in the $service log"
      sleep 2
    done
  done
}
traced /api/admin/jobs backend
traced /meta ml
if docker compose logs --no-color frontend backend ml 2>/dev/null | grep -q "smoke-secret-value"; then
  fail "a query string reached a log"
fi
echo "ok  request ids join the nginx and service logs, without query strings"

# Metrics are on in this stack, readable by the other containers and not by visitors.
inside() { docker compose exec -T backend python -c "import urllib.request as u; print(u.urlopen('$1').read().decode())"; }
backend_metrics=$(inside http://127.0.0.1:8000/metrics)
for name in http_requests_total smartagri_job_succeeded smartagri_queue_length; do
  echo "$backend_metrics" | grep -q "^$name" || fail "the backend metrics lack $name"
done
inside http://ml:8001/metrics | grep -q "^smartagri_predictions_total" || fail "no prediction count in the ML metrics"
if curl -s "$BASE/metrics" | grep -q "^# HELP"; then fail "nginx serves the metrics to visitors"; fi
echo "ok  metrics inside the stack only"

# A stopped database must show on /health, which the outside uptime check reads.
docker compose stop db >/dev/null 2>&1
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$BASE/health" || true)
docker compose start db >/dev/null 2>&1
[ "$code" = "503" ] || fail "/health returned $code without the database (wanted 503)"
for i in $(seq 1 30); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/health" || true)" = "200" ] && break
  [ "$i" = "30" ] && fail "/health did not recover after the database came back"
  sleep 2
done
echo "ok  /health follows the database"

# While the backend is away nginx cannot pass requests on, and must not log their tokens.
docker compose stop backend >/dev/null 2>&1
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 90 -X POST "$BASE/auth/reset-password?code=smoke-error-secret" \
  -H 'Referer: http://localhost/reset-password?token=smoke-error-secret' || true)
docker compose start backend >/dev/null 2>&1
case "$code" in 502|504) ;; *) fail "a stopped backend gave $code (wanted 502 or 504)" ;; esac
if docker compose logs --no-color frontend 2>/dev/null | grep -q "smoke-error-secret"; then
  fail "an nginx error line holds a token"
fi
for i in $(seq 1 40); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/health" || true)" = "200" ] && break
  [ "$i" = "40" ] && fail "the backend did not come back"
  sleep 3
done
echo "ok  an unreachable backend logs no tokens"

echo "Smoke test passed."
