#!/usr/bin/env bash
# OWASP ZAP baseline scan of the running Docker stack, from inside the nginx
# container's network. Passive checks only and no sign-in: it reads the pages and
# answers a visitor gets, it does not attack them. The AJAX spider does click
# things, so point it at a throwaway stack only.
#
# Run from the repository root with the stack up (and COMPOSE_* set as for
# smoke.sh). Verdicts on rules are in .github/zap-rules.conf: a FAIL rule fails
# the run, a WARN is listed in the report, IGNORE is explained in docs/audit.md.
set -euo pipefail

IMAGE="ghcr.io/zaproxy/zaproxy:2.17.0@sha256:c2d63bbb2d907a5c5257914fb20e26e969c92b25f265def7f89f08203f912882"

frontend=$(docker compose ps -q frontend)
[ -n "$frontend" ] || { echo "FAIL: the frontend container is not running" >&2; exit 1; }

# Docker needs a Windows path under Git Bash; `pwd -W` gives one there.
work="$(pwd -W 2>/dev/null || pwd)/zap-report"
mkdir -p zap-report
cp .github/zap-rules.conf zap-report/rules.conf
# The scanner runs as its own user inside the container.
chmod -R a+rwX zap-report

# -j: also crawl with a real browser, as the pages are drawn by JavaScript.
# -I: warnings do not fail the run, FAIL rules still do.
# The caps keep the crawler from starving Docker itself (an uncapped scan hung
# Docker Desktop on a PC where Docker has 4 GB). It starts more browsers on more
# cores, so cores are capped too; with too little memory it dies with exit 3.
# -T stops waiting after 10 minutes.
MSYS_NO_PATHCONV=1 docker run --rm --name smartagri-zap --network "container:$frontend" \
  --cpus 2 --memory 2g --memory-swap 3g -e PYTHONUNBUFFERED=1 \
  -v "$work:/zap/wrk:rw" "$IMAGE" \
  zap-baseline.py -t http://localhost/ -j -I -m 1 -T 10 \
  -c rules.conf -r report.html -J report.json
