# Browser tests (Playwright)

Three parts, all run on a **production build** and on a **copy of the data**, never the real database:

- **Journeys** (`journeys/`): one main path per role. Guest (language and theme switching keep state, sign-in form),
  land owner and trader finishing one order together (list with a photo, lower offer, note, counter-offer, buyer accepts, pay, deliver,
  confirm, rate), a guest getting a crop recommendation, a land owner from a new farm to a tracked cultivation, the admin
  answering feedback and exporting every CSV, dual-role (role chooser, role switch, cannot order own listing), admin (suspend and restore a user), imported account (held until it chooses its own password), live updates (`live.spec.js`: one
  person acts and the other's open page shows it within seconds, also after a dropped connection).
- **Authenticator app** (`mfa.spec.js`, project `mfa`, runs last): enrols the run's admin on Admin > Security, signs in through the form with a code and with a recovery code, then always switches it off again (`totp.js` makes the codes). If a run dies before that, the admin is stuck behind the code step: run `python scripts/reset_admin_mfa.py <email>` in `backend` for the audit copy.
- **Sweep** (`sweep.spec.js`): every page in `pages.js`, in English, Sinhala and Tamil, light and dark. Checks sideways
  scroll, elements past the right edge, clipped labels, that the Sinhala/Tamil font really loaded, English left on
  Sinhala and Tamil pages (`english.js`), console errors and
  axe (WCAG 2.1 AA). Problems already listed in `docs/audit.md` are allowed through `known-issues.js`; a new problem
  fails, and so does a known one that has gone (delete its entry when the fix lands).
- **Lighthouse** (`lighthouse.spec.js`, project `lighthouse`, runs after everything else): four key pages as a phone
  and a desktop. Fails on an accessibility score under 90; the other scores are written to
  `test-results/lighthouse/scores.json`. Run it alone with `npx playwright test --project=lighthouse --no-deps`.

Prefer selecting by role and accessible name (`getByRole`, `getByLabel`), so a control that loses its name fails a
test. Some card, table and field selectors still use CSS.

Each run registers its own throwaway accounts (`e2e-<run>-…@example.com`) and deletes them, with everything they
made, at the end (`E2E_KEEP=1` keeps them). The admin is read from the environment.

## Run locally

1. Database: the audit copy (`smartagri_audit` on Docker PostgreSQL 16, port 5434).
2. Backend and ML service from the copy's folder (its own `.env` points at the audit database).
3. Frontend: `npm run build`, then `npx vite preview --port 5173`.
4. `frontend/e2e/.env.e2e` (git-ignored) holds a throwaway admin of the audit copy:

   ```
   E2E_ADMIN_EMAIL=...
   E2E_ADMIN_PASSWORD=...
   ```

5. `npm run e2e` (or `e2e:journeys`, `e2e:sweep`). Locally the installed Chrome is used.

Other settings: `E2E_BASE_URL` (default `http://localhost:5173`), `E2E_API_URL` (default `http://localhost:8000`),
`E2E_SWEEP_REPORT=1` (write every sweep finding to `test-results/sweep/` instead of failing).

Sign-in and registration are rate-limited per address (10 and 5 a minute). A run makes more sign-ins and
registrations than that, so a second run within a minute waits once during setup.

## In CI

The `docker-smoke` job builds the Docker stack, runs `smoke.sh`, then these tests through nginx at `http://localhost`
with a throwaway admin that exists only in that job's containers.

nginx sends the Content-Security-Policy as report-only, so nothing breaks when a page needs something the policy does
not allow. `watchErrors` in `helpers.js` turns each such report into a console error, which fails the test. `vite
preview` sends no policy, so only a run against the Docker stack checks it. After the browser tests, CI runs the ZAP
baseline scan (`.github/scripts/zap.sh`; see `docs/audit.md`).

## Screenshots

`screenshots.spec.js` takes every image in `screenshots/`, with made-up data from `screenshots.setup.js`. It needs an
**empty** Docker stack and refuses one that already has users. Use a Compose project of its own, so removing it
afterwards touches nothing else (the same variables as the smoke test, in Git Bash):

```bash
export COMPOSE_PROJECT_NAME=smartagri-shots COMPOSE_PATH_SEPARATOR=:
export COMPOSE_FILE=docker-compose.yml:.github/docker-compose.smoke.yml
export SECRET_KEY=... POSTGRES_PASSWORD=... ADMIN_EMAIL=demo.admin@example.com ADMIN_PASSWORD=...   # throwaway values
docker compose up -d --build --wait
cd frontend
E2E_BASE_URL=http://localhost E2E_API_URL=http://localhost E2E_ADMIN_EMAIL=$ADMIN_EMAIL E2E_ADMIN_PASSWORD=$ADMIN_PASSWORD \
  npx playwright test -c screenshots.config.js
cd .. && docker compose down -v
```

`SHOT_PHOTOS` may name a folder of crop photos (`tomato.jpg`, `onion.jpg`, `farm.jpg`, …) and `SHOT_OUT` another
output folder. The Scheduled jobs page shows "Not run yet" until the worker's jobs have run once.
