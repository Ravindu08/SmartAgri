# Changelog

All notable changes to SmartAgri. Versions follow [semantic versioning](https://semver.org/).

## [3.0.0] - not yet released

### Fixed (checks of 2026-12-23, smaller items)
- A NUL character in a search or a text field is refused with 422 instead of a server error.
- A listing the seller marked Sold while stock remained stays Sold when an order on it is rejected or cancelled, and
  completing an order no longer turns an archived listing into a Sold one.
- Deleting a listing waits for an order being placed, so the order can no longer be deleted with it.
- Changing the password is rate limited; the reset form's API has the same 255-character maximum as the others.
- The owner is told (bell) when an admin archives their listing.
- Signing out clears cached orders and listings in that tab.
- Deleting an account also deletes the feedback it sent; the Privacy page and the delete dialog say so.
- Notices show "10 kg", not "10.000 kg", with the number before the unit in Sinhala; the "Offer" line in an order's
  messages is translated.
- The backend, ML, worker and scheduler containers no longer run as root (existing volumes need one `chown`, see
  `docs/runbook.md`). The web server keeps a root main process for the HTTPS keys; its workers are unprivileged.

### Fixed (audit phase 8, checks with real data)
- Trader Requests: the pending status pill (2.48:1) and the red "Cancel request" link (3.65:1) were below the 4.5:1
  contrast minimum, and so was the Delete button on an Admin Feedback card. New `--red-text` and `--amber-text`
  colours (light and dark) fix all three. The page sweep missed them because its accounts have no data, so a new spec,
  `journeys/populated-contrast.spec.js`, opens them with a pending request and a feedback card.
- Admin Farms: the scrollable table could not be reached with the keyboard at phone width.
- Selling units (bag, crate, quintal, ton, box, packet, bottle, unit) were English on Sinhala and Tamil pages. They now
  use agreed words everywhere a unit is shown, in the unit list too; the stored value stays English.
- Checked on a copy with data in real Chrome: every Land Owner, Trader, Admin and public page in English, Sinhala and
  Tamil, both themes, at 390 to 1920 px (no sideways scroll, the Sinhala and Tamil fonts load); the order journey
  between two roles; Lighthouse accessibility 100 on all eight pages. Load test, 100 visitors at once: listings
  95th percentile 63 ms, but predictions 8.7 s with 14 dropped connections (one ML process; the Docker stack also
  runs one, so a busy day needs more ML workers). Not covered: Edge, Firefox, phones, Windows scaling, a keyboard-only
  walk, a screen reader.

### Changed (audit phase 7, cleanup)
- The tracked `backend/.env.docker` is now `backend/.env.docker.example`: it holds placeholders only, but its name looked
  like a secrets file. `docker-compose.yml` reads it, then an optional untracked `backend/.env.docker`, so nothing else
  has to change on a server (after `git pull` the old file is gone: create `backend/.env.docker` with the server's own
  values, or keep a compose override). `backend/.env.docker` is git-ignored.
- `npm run lint` now fails on any ESLint warning (there were 19). The four trader order pages share one
  `useOrders` hook instead of copying the same fetch; six leftover `eslint-disable` comments are gone and the ones
  that stay say why.
- Nine names that nothing outside their own file used are no longer exported, and the unused `FEAT_ICONS` table is gone.
- Two of the largest page files are smaller: the Marketplace page's text and small UI parts moved to
  `pages/marketplace/` (2,958 to about 2,040 lines) and the Crop Recommendation page's text and soil guide dialog to
  `pages/recommendation/` (1,794 to about 1,380). No behaviour change. Tailwind now scans the new folder.
- SCREENSHOTS.md no longer lists the admin pages that were removed in phase 3 (add a user, CSV imports).

### Changed (audit phase 6, enforced Content-Security-Policy)
- nginx now **enforces** the Content-Security-Policy (it was report-only) and adds `frame-ancestors 'self'`. Violations
  are still reported to `/api/csp-report` and logged. The browser tests run every page of every role, the order and
  cultivation journeys, both PDF downloads and the live socket under the enforced policy, and a new spec proves the
  browser blocks an inline script, an inline style attribute and an outside image. `smoke.sh` fails if the header is
  missing, report-only, or lacks `frame-ancestors` or `report-uri`.

### Changed (audit phase 5, admin load errors and polish)
- A failed load on an admin page (users, marketplace, farms, activity, reports, harvest forecast, dashboard, jobs,
  feedback) now says so and offers Try again; it used to look like an empty list. One `ErrorState` component.
- Destructive clicks ask in the page (`ConfirmDialog`, keyboard and screen-reader friendly) instead of a browser dialog.
- Admin: line icons replace emoji, stat cards and links use the brand green (red only for suspended and open feedback),
  removed accounts show as "Deleted user" in si/ta, action failures are translated, "Scheduled Jobs" in title case.
- The admin user list pages and filters by role in SQL and skips (and logs) a row that does not validate; a malformed
  `ADMIN_EMAIL` now stops start-up instead of creating an account the API cannot read back.
- Copy: the Home hero no longer shows three made-up live cards; plain headline, login wording ("Log in", "Log out"),
  one name for the marketplace (Marketplace) and the crop page (Crop Guidance) in en/si/ta; help and the admin tour no
  longer describe accounts created by an administrator. The API reports version 3.0.0.

### Added (audit phase 4, operations)
- A separate `beat` service runs the scheduler (it used to live inside the worker, where its death went unnoticed).
  Its schedule file is on the `beatdata` volume; the worker runs 2 jobs at once.
- `/health/jobs`: 200 while the hourly job keeps starting, 503 when it has not started for 2 hours. The beat
  container's healthcheck uses the same test (`python -m app.services.job_health`).
- `scripts/backup_db.py`: a nightly `pg_dump` that is read back before it counts, optional copy to Azure Blob
  Storage, 14-day retention, and `--check` for the newest dump's age.
- `docs/runbook.md`: backup, restore, deploy, rollback to `sha-<commit>` images (`docker-compose.rollback.yml`),
  scheduler trouble-shooting, and which alerts exist.

### Changed (audit phase 3, data integrity)
- Stock, prices and farm size are exact decimals in the database (3 and 2 places) with CHECK rules, so stock that
  adds up to zero is marked Sold (it stayed on sale with 5e-17 left). Extra decimals are rounded; a value that
  rounds to zero is refused. Cultivation sessions belong to a real user (foreign key) and use real dates.
  Migration `c9d0e1f2a3b5` (stops with a message if a live Visitor account or a rule-breaking row exists; deletes
  and counts cultivation sessions whose owner does not exist).
- `alembic check` runs in CI, and the model/migration drift (`ix_notifications_is_read`) is fixed.
- Feedback is sent to `/api/contact/submit-feedback` (was on the admin router).

### Removed
- The Visitor role: a guest has no account and no role. A deleted account with finished orders stays as a closed
  shell (role Trader, no roles, cannot sign in).
- Admins can no longer create accounts, import users or farms from CSV, change roles, rename or change the e-mail of
  an account: only suspend, unsuspend and delete. With no imports left, the forced "change the shared password"
  step is gone too (`users.must_change_password` dropped by the same migration).

### Changed (audit phase 2, codes, tokens and sign-in)
- Password-reset tokens and e-mail codes (sign-up and e-mail change) are stored as SHA-256 hashes and compared in
  constant time. Five wrong tries drop a code; the migration clears codes that were pending. Migration `b8c9d0e1f2a4`.
- Ten wrong passwords in a row lock an account for 15 minutes; the message is the same as for a wrong password.
- `dnspython` 2.9.2 (two advisories).

### Changed (audit phase 1, abuse and bounds)
- An archived or taken-down listing, or one of a suspended or leaving seller, is a `404` for everyone but its owner
  and admins (it opened for anyone with the link).
- Quantity, price and offers have upper bounds and refuse `inf`/`nan`; a new listing starts Active; an order total that
  would overflow is refused before payment (it caused a `500`).
- Rate limits: creating listings (20 an hour), orders (30), negotiation (60), payments and ratings (20), and, per
  address, the guest prediction (20 a minute) and weather (30 a minute) tools, which stay open to guests.
- Marketplace lists are paged (24 at a time, "Show more"); `%` and `_` in a search match themselves.
- A rating of an order is visible only to its buyer and seller.

### Fixed
- Browser tab titles follow the chosen language (English, Sinhala, Tamil).

### Removed
- The admin authenticator-app sign-in built earlier in this version (`docs/adr/0007`). Admins sign in with the
  password alone. Migration `y5z6a7b8c9d0` drops its two tables; `pyotp`, `cryptography` and `qrcode` are gone.

### Documentation
- The team's approval letter, proposal and presentation are no longer part of the repository.
- README: architecture diagram and sections on background jobs, live updates, monitoring and infrastructure; DOCS.md
  brought up to date.


### Testing and quality
- Browser journeys for a guest's crop recommendation, for farm to crop to cultivation, and for the admin's feedback
  and CSV exports.
- CI fails when backend coverage drops (89% API, 84% ML service), or Lighthouse accessibility is under 90.
- A Locust load test with targets (`backend/loadtest/`).
- The two background images are now WebP: about 0.3 MB each instead of 2.6 and 2.7 MB.
- Fixed: an admin CSV export with nothing to list was an empty file; it now has its header row.
- Fixed: a page could load blank after an update, because the browser reused the old `index.html`. It is now rechecked
  on every visit, and a bundle that is gone answers 404 (rebuild the `frontend` image).
- Fixed: on the admin Feedback page, switching tabs just after a reply could show the wrong list.
- The admin dashboard cards all show the icon above the text; in Tamil on narrow phones they are one to a row.
- Fixed: the payment dialog was English only; it now follows the chosen language. The translation test also catches
  a whole language missing from a block.

### Observability
- `/health` now checks the database and answers `503` when it cannot be reached.
- Docker logs are one JSON line per event, with a request ID shared by nginx, the backend and the ML service. Query
  strings, e-mail addresses, phone numbers and tokens are kept out of them.
- Optional error tracking (Sentry) for the backend, ML service, worker and browser, and optional metrics sent to
  Grafana Cloud with a committed dashboard. Both are off until their settings are filled in (DOCS.md, ADR 0006).

### Changed
- **Deleting your account now waits 7 days.** `DELETE /auth/me` starts the wait; until it ends the user can sign in
  and press "Keep my account", their listings are hidden and no new orders can be placed by or to them. One e-mail
  confirms the request. It is refused while any of their orders is Pending, Confirmed or Delivered, and so is deleting
  a user from the admin panel.
- **A deletion no longer takes the other side's orders with it.** Finished orders, their messages and ratings stay,
  under the name "Deleted user"; the account itself is emptied. The person's photos are removed from disk unless
  another record uses them.

### Added
- Live updates over a WebSocket (`/ws`): bells, orders, the order-note dialog and the admin Jobs page change on screen
  as soon as something is saved, without a reload. A signal only says what kind of thing changed and the page fetches
  it as before. Without a connection the pages poll as they always did. nginx has a `/ws` location (rebuild the
  `frontend` image). See DOCS.md and ADR 0005.
- Admin > Scheduled jobs: when each of the worker's seven jobs last ran, whether it succeeded, what it did and when it
  is due next, with a warning when no job has run for 35 minutes. A weather job that cannot fetch any district's
  forecast now counts as failed.
- Messages the app sends on its own, from the worker (none without Redis). Farm weather alerts at 05:30 (rain of
  30 mm or more tomorrow: bell and e-mail; 35°C or more, under 5 mm of rain in 14 days, or two very humid days: bell
  only), a bell warning when 20 mm of rain is due within 3 hours, a bell and e-mail warning a day before a Pending
  order is cancelled, an e-mail at 18:00 about tomorrow's farm tasks, and a Monday summary of new listings for
  traders. Each is sent once. A Settings switch turns the e-mails among them off (`PUT /auth/me/email-alerts`).
- A nightly clean-up job: carries out due deletions, removes accounts whose e-mail was not confirmed within 7 days
  (only if they own nothing), clears expired codes and tokens, and deletes read notifications after 90 days and all
  after a year. Without a worker, due deletions run when the backend starts and when someone signs in.
- A job queue (Redis + Celery): with `REDIS_URL` set, a worker sends all queued e-mail and retries failures. Without it,
  or when Redis is down, the backend sends the mail itself after the response. The production Compose file starts
  `redis` and `worker` but leaves the queue off until a server sets `SMARTAGRI_REDIS_URL` (see DOCS.md).
- With Redis, week-old Pending orders are cancelled by an hourly job, prediction and weather caches and rate-limit
  counts are kept in Redis, and everything falls back to memory when Redis is away.
- Cancelling an expired order now locks the order and its listing, so stock cannot be restored twice or overwritten
  by an order placed at the same moment.
- The reply to a user's feedback is e-mailed in the background, no longer inside the admin's request.
- Mail to reserved test and demo domains (`example.com`, `.test` and the like) is never sent.
- Content-Security-Policy violations are sent to `POST /api/csp-report`, which only logs the rule, the blocked origin
  and the page path.
- "Download my data" (Settings > Account, all roles): `GET /auth/me/export` returns one JSON file with the signed-in
  user's profile, farms, crops, cultivations and tasks, listings, orders (with messages and payments), ratings,
  notifications, activity and feedback. Other people appear by name only; password hashes, tokens, security codes and
  the payment-gateway payload never leave. An allowlist per table (`services/data_export.py`) keeps new columns out
  until someone adds them. English, Sinhala and Tamil text.
- Privacy page at `/privacy` (footer link, English, Sinhala and Tamil): what is kept, who can see it, cookies and
  storage, the weather lookup, and how to download or delete your data.
- Content-Security-Policy in nginx, **report-only** for now: browsers report what it would block and block nothing.
  The browser tests fail on any violation when they run against the Docker stack. nginx no longer sends its version, and
  now sends `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy` and a `Permissions-Policy` that turns off
  microphone, location, payment and USB access.
- An OWASP ZAP baseline scan of the Docker stack in CI (`.github/scripts/zap.sh`; verdicts in
  `.github/zap-rules.conf`). It is passive and does not sign in.

### Fixed
- The backend's log went silent after startup: the database migration switched off every existing logger.
- Signed in, in Sinhala or Tamil, the header no longer covers the "My Dashboard" link on wide screens.

### Changed
- Sign-in security (`docs/adr/0003`): the refresh token moved from localStorage into an httpOnly, Secure, SameSite=Lax
  cookie on `/auth`; the access token (now 15 minutes) lives only in memory, and the page gets a new one before it
  renders. Refresh tokens rotate (new table `refresh_tokens`, migration `s9t0u1v2w3x4`); one used again after a
  10-second overlap signs the user out everywhere. New `POST /auth/logout`. `/auth/refresh` and `/auth/logout` need the
  `X-Requested-With: smartagri` header and an allowed `Origin`. **Everyone is signed out once at deploy.** Open the app
  on `localhost`, not `127.0.0.1`.

### Added
- Database fixes: indexes on the four foreign keys that had none (migration `r8s9t0u1v2w3`), explicit connection-pool
  settings (`DB_POOL_*` env vars), gzip for text responses in nginx, and `scripts/move_photos_to_files.py` (dry run by
  default) to move old base64 photos into `/uploads` files.
- TypeScript start (`docs/adr/0002`): `tsconfig.json`, and `services/`, `utils/` and the app context are now `.ts` and
  `.tsx`, with every API call typed. Request and response shapes are generated from both services' OpenAPI schemas
  (`npm run gen:api`, committed in `frontend/src/types/`). CI runs `npm run typecheck` and fails if the generated types
  are out of date. The page files stay JavaScript for now. Unit tests are found in `.ts` files too.
- Lint and format checks: ruff and layer rules (import-linter) for Python, ESLint and Prettier for the frontend, run
  before each commit (pre-commit, installed by `setup.bat`) and in CI. gitleaks and a check against the local `.env`
  values stop secrets from being committed. The code was reformatted once (`.git-blame-ignore-revs`).
- `docs/baseline.md`: tests, response times, database queries, Lighthouse and axe scores before the upgrade.
- `docs/adr/`: decision records, starting with 0001 (local database in Docker).
- `docker-compose.dev-db.yml`: optional local PostgreSQL 16 on port 5434, the server's version.
- Start-up line naming the database each service uses (never the password).
- Test guard: the backend tests refuse any database whose name does not end in `_test`.
- CI downloads the trained model and runs every backend test file; any skipped test fails the run.
- The Docker smoke test uploads a photo through each service and reads both back through nginx, before and after the
  containers are recreated.
- Playwright browser tests (`frontend/e2e/`), run in CI against the Docker stack: one journey per role (guest, land
  owner and trader finishing an order together, dual-role, admin) and a sweep of every page in three languages and both
  themes for sideways scroll, cut-off content, clipped labels, console errors and axe. Problems already in
  `docs/audit.md` are listed by ID and allowed until fixed. Each run makes and deletes its own throwaway accounts.
- Accounts created by the user or farm CSV import must choose their own password at first login (`/change-password`);
  until then the API and the ML service refuse everything else. Needs the `users.must_change_password` migration,
  which the backend applies when it starts. Accounts imported before this change are not affected.

### Changed
- `.gitignore` shares only `docs/baseline.md`, `docs/audit.md`, `docs/adr/` and `docs/model-card.md`; other files in
  `docs/` stay private.
- `start-services.bat` and `stop-services.bat`: plain ASCII with Windows line endings, wait for each service to answer
  instead of a fixed 8 seconds, and stop services by command line and port instead of window title.
- Container images pinned to exact versions in Compose, the Dockerfiles and CI.
- The backend runs Python 3.13.18 on the PC, in CI and in Docker. uv (`backend/pyproject.toml` + `uv.lock`) replaces
  the two `requirements*.txt` files, and the new `setup.bat` installs the backend and frontend packages.
- Passwords are stored with Argon2 (pwdlib) instead of PBKDF2 (passlib); existing passwords keep working and are
  upgraded at the next login, so older code cannot check an upgraded one. Tokens use PyJWT instead of python-jose,
  in the same format, so nobody is signed out.
- The ML service is split from one 1,863-line file into `predict/`, `guidance/`, `cultivation/` and `weather/`
  packages; its requests and responses are unchanged.

## [2.0.0] - 2026-12-05

The app as it was before the upgrade plan: land owners, traders, dual-role accounts and admin; crop recommendation
(Random Forest + XGBoost) with explanations; crop guidance and cultivation tracking; marketplace with negotiation,
simulated payments and ratings; English, Sinhala and Tamil; light and dark themes.
