# Browser tests (Playwright)

Two parts, both run on a **production build** and on a **copy of the data**, never the real database:

- **Journeys** (`journeys/`): one main path per role. Guest (language and theme switching keep state, sign-in form),
  land owner and trader finishing one order together (list with a photo, lower offer, note, counter-offer, buyer accepts, pay, deliver,
  confirm, rate), dual-role (role chooser, role switch, cannot order own listing), admin (suspend and restore a user), imported account (held until it chooses its own password).
- **Sweep** (`sweep.spec.js`): every page in `pages.js`, in English, Sinhala and Tamil, light and dark. Checks sideways
  scroll, elements past the right edge, clipped labels, that the Sinhala/Tamil font really loaded, English left on
  Sinhala and Tamil pages (`english.js`), console errors and
  axe (WCAG 2.1 AA). Problems already listed in `docs/audit.md` are allowed through `known-issues.js`; a new problem
  fails, and so does a known one that has gone (delete its entry when the fix lands).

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

Sign-in and registration are rate-limited per address (10 and 5 a minute). A run uses 9 sign-ins and 4
registrations, so a second run within a minute waits once during setup.

## In CI

The `docker-smoke` job builds the Docker stack, runs `smoke.sh`, then these tests through nginx at `http://localhost`
with a throwaway admin that exists only in that job's containers.
