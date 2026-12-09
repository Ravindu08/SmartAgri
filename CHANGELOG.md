# Changelog

All notable changes to SmartAgri. Versions follow [semantic versioning](https://semver.org/).

## [Unreleased]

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
