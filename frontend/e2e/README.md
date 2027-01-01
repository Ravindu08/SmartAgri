# Browser tests (Playwright)

Three parts, all run on a **production build** and a **copy of the data**, never the real database:

- **Journeys** (`journeys/`): the main path for each role (guest, land owner, trader, dual role, admin), a full order
  between two people, and live updates.
- **Sweep** (`sweep.spec.js`): every page in `pages.js`, in three languages, light and dark. Checks layout overflow,
  clipped labels, fonts, untranslated English, console errors and axe (WCAG 2.1 AA). Known problems in `docs/audit.md`
  are allowed through `known-issues.js`; a new one fails, and so does one that has gone (delete its entry).
- **Lighthouse** (`lighthouse.spec.js`): four key pages, phone and desktop. Accessibility under 90 fails; other scores
  go to `test-results/lighthouse/scores.json`. Alone: `npx playwright test --project=lighthouse --no-deps`.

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

The `docker-smoke` job builds the Docker stack and runs `smoke.sh`, these tests through nginx, then the ZAP scan
(`.github/scripts/zap.sh`). Only this stack sends the Content-Security-Policy (`vite preview` does not): a violation
fails the test, and `journeys/csp.spec.js` runs with `E2E_EXPECT_CSP=1`.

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
output folder. The Scheduled Jobs page shows "Not run yet" until the worker's jobs have run once.
